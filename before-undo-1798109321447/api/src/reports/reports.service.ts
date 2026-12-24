import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

const num = (v: unknown) => Number(v ?? 0);

@Injectable()
export class ReportsService {
  constructor(private dataSource: DataSource) {}

  private async one<T = Record<string, unknown>>(sql: string): Promise<T> {
    const rows: T[] = await this.dataSource.query(sql);
    return rows[0];
  }

  async summary() {
    const patients = await this.one<{ total: string; recent: string }>(
      `SELECT COUNT(*) AS total,
              COUNT(*) FILTER (WHERE "createdAt" > NOW() - INTERVAL '30 days') AS recent
       FROM patients`,
    );

    const appointments = await this.one<{ today: string; upcoming: string }>(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'booked'
           AND ("startsAt" AT TIME ZONE 'Africa/Cairo')::date = (NOW() AT TIME ZONE 'Africa/Cairo')::date) AS today,
         COUNT(*) FILTER (WHERE status = 'booked' AND "startsAt" > NOW()) AS upcoming
       FROM appointments`,
    );

    const beds = await this.one<{ total: string; occupied: string }>(
      `SELECT COUNT(*) AS total,
              COUNT(*) FILTER (WHERE status = 'occupied') AS occupied
       FROM beds`,
    );

    const revenue = await this.one<{ total: string; paid: string; insurerDue: string }>(
      `SELECT COALESCE(SUM(total), 0) + (SELECT COALESCE(SUM(CASE WHEN "kind" = 'refund' THEN -"amount" ELSE "amount" END), 0) FROM receipts WHERE "admissionId" IS NULL) AS total, COALESCE(SUM(paid + CASE WHEN "insurerCollectedAt" IS NOT NULL THEN "insurerShare" ELSE 0 END), 0) + (SELECT COALESCE(SUM(CASE WHEN "kind" = 'refund' THEN -"amount" ELSE "amount" END), 0) FROM receipts WHERE "admissionId" IS NULL) AS paid, COALESCE(SUM("insurerShare") FILTER (WHERE "insurerCollectedAt" IS NULL), 0) AS "insurerDue"
       FROM invoices WHERE status <> 'void'`,
    );

    const lowDrugs = await this.one<{ n: string }>(
      `SELECT COUNT(*) AS n FROM (
         SELECT d.id
         FROM drugs d
         LEFT JOIN inv_items i ON i."drugId" = d.id
         LEFT JOIN stock_balances b ON b."itemId" = i.id AND b."storeId" = (SELECT id FROM stores WHERE kind = 'pharmacy' AND "isActive" LIMIT 1)
         GROUP BY d.id, d."reorderLevel"
         HAVING COALESCE(SUM(b.qty) FILTER (WHERE b."expiryDate" > CURRENT_DATE), 0) <= d."reorderLevel"
       ) x`,
    );

    const expiring = await this.one<{ n: string }>(
      `SELECT COUNT(*) AS n FROM stock_balances b JOIN inv_items i ON i.id = b."itemId"
       WHERE i."drugId" IS NOT NULL AND b.qty > 0 AND b."storeId" = (SELECT id FROM stores WHERE kind = 'pharmacy' AND "isActive" LIMIT 1)
         AND b."expiryDate" <= CURRENT_DATE + INTERVAL '90 days'`,
    );

    const blood = await this.one<{ n: string }>(
      `SELECT COUNT(*) AS n FROM blood_units
       WHERE status = 'available' AND "expiryDate" > CURRENT_DATE`,
    );

    const pending = await this.one<{ lab: string; rad: string; rx: string }>(
      `SELECT
         (SELECT COUNT(*) FROM lab_orders WHERE status = 'ordered') AS lab,
         (SELECT COUNT(*) FROM radiology_orders WHERE status = 'ordered') AS rad,
         (SELECT COUNT(*) FROM prescriptions WHERE status = 'pending') AS rx`,
    );

    const monthly: { month: string; total: string; paid: string }[] =
      await this.dataSource.query(
        `SELECT month, SUM(total) AS total, SUM(paid) AS paid FROM (
           SELECT to_char(date_trunc('month', "createdAt"), 'YYYY-MM') AS month, total,
                  paid + CASE WHEN "insurerCollectedAt" IS NOT NULL THEN "insurerShare" ELSE 0 END AS paid
           FROM invoices WHERE status <> 'void' AND "createdAt" > NOW() - INTERVAL '6 months'
           UNION ALL
           SELECT to_char(date_trunc('month', "createdAt"), 'YYYY-MM'), CASE WHEN "kind" = 'refund' THEN -"amount" ELSE "amount" END, CASE WHEN "kind" = 'refund' THEN -"amount" ELSE "amount" END
           FROM receipts WHERE "admissionId" IS NULL AND "createdAt" > NOW() - INTERVAL '6 months'
         ) x GROUP BY 1 ORDER BY 1`,
      );

    const totalRev = num(revenue.total);
    const paidRev = num(revenue.paid);

    return {
      patients: { total: num(patients.total), recent: num(patients.recent) },
      appointments: {
        today: num(appointments.today),
        upcoming: num(appointments.upcoming),
      },
      beds: {
        total: num(beds.total),
        occupied: num(beds.occupied),
        occupancyPct: num(beds.total)
          ? Math.round((num(beds.occupied) / num(beds.total)) * 100)
          : 0,
      },
      revenue: {
        total: totalRev,
        paid: paidRev,
        outstanding: Math.round((totalRev - paidRev - num(revenue.insurerDue)) * 100) / 100, insurerDue: num(revenue.insurerDue),
      },
      pharmacy: { lowStock: num(lowDrugs.n), expiringBatches: num(expiring.n) },
      bloodUnitsAvailable: num(blood.n),
      pending: {
        lab: num(pending.lab),
        radiology: num(pending.rad),
        prescriptions: num(pending.rx),
      },
      monthlyRevenue: monthly.map((m) => ({
        month: m.month,
        total: num(m.total),
        paid: num(m.paid),
      })),
    };
  }
}
