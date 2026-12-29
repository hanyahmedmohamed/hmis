import { BadRequestException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { PricesController } from '../inventory/prices.controller';
import { syncExtras } from '../inventory/sync-extras';
import { companyShares } from '../billing/shares';

export async function quoteVisit(db: DataSource, clinicId: string, visitTypeId: string, companyId: string, copayPct: number | null = null) {
  const [c] = await db.query(`SELECT t."name", cs."serviceId" FROM "clinic_services" cs JOIN "visit_types" t ON t."id" = cs."visitTypeId"
    WHERE cs."clinicId" = $1 AND cs."visitTypeId" = $2 AND cs."isActive" AND t."isActive"`, [clinicId, visitTypeId]);
  if (!c) throw new BadRequestException('نوع الكشف ده مش متاح في العيادة دي');
  const q = await new PricesController(db).quoteBasket([{ serviceId: c.serviceId, qty: 1 }], companyId);
  const unitPrice = q.lines[0].unitPrice;
  const medical = q.feeLines[0];
  const total = Math.round((unitPrice + (medical?.amount ?? 0)) * 100) / 100;
  // نفس حساب الفاتورة: الكاش بيدفع الكل، والآجل حسب تحمّل العقد
  const [s] = await db.query('SELECT "category" FROM "price_list" WHERE "id" = $1', [c.serviceId]);
  const lines = [{ key: 'v', quantity: 1, unitCents: Math.round(unitPrice * 100), category: s.category, serviceId: c.serviceId }];
  const fees = medical ? [{ feeOf: 'v', quantity: 1, unitCents: Math.round(medical.amount * 100), category: s.category }] : [];
  const share = await companyShares(db.manager, companyId, '00000000-0000-0000-0000-000000000000', [...lines, ...fees], copayPct);
  if (copayPct != null && !share) throw new BadRequestException('التعاقد النقدي مفيهوش نسبة تحمّل');
  const patientFee = share ? (Math.round(total * 100) - share.total) / 100 : total;
  return {
    visitType: c.name as string,
    serviceId: c.serviceId as string,
    unitPrice,
    feePct: medical?.pct ?? 0,
    fee: total,
    patientFee,
    copayPct,
  };
}

// بيعيد تسعير حجز كشفه لسه منزلش بالتعاقد الجديد. لو الكشف نزل، سعره بيتعدل من بنود الحساب
export async function rebook(db: DataSource, booking: Record<string, any>, companyId: string, copayPct: number | null) {
  const q = await quoteVisit(db, booking.clinicId, booking.visitTypeId, companyId, copayPct);
  return { ...booking, ...q, companyId };
}

// بينزل الكشف في حساب المريض مرة واحدة، بالسعر اللي اتحفظ وقت الحجز
export async function chargeVisit(m: EntityManager, visitId: string, email: string) {
  const [v] = await m.query('SELECT "patientId", "companyId", "booking" FROM "visits" WHERE "id" = $1 FOR UPDATE', [visitId]);
  const b = v?.booking;
  if (!v?.companyId || !b?.serviceId || b.chargeId) return;
  const [s] = await m.query('SELECT "name", "category" FROM "price_list" WHERE "id" = $1', [b.serviceId]);
  if (!s) throw new BadRequestException('خدمة الكشف اتمسحت من دليل الخدمات');
  const [row] = await m.query(
    `INSERT INTO "patient_charges" ("kind", "patientId", "visitId", "companyId", "serviceId", "category", "description", "qty", "unitPrice", "createdBy", "feePct")
     VALUES ('outpatient', $1, $2, $3, $4, $5, $6, 1, $7, $8, $9) RETURNING "id"`,
    [v.patientId, visitId, v.companyId, b.serviceId, s.category, s.name, b.unitPrice, email, b.feePct ?? 0]);
  await m.query('UPDATE "visits" SET "booking" = "booking" || $2::jsonb WHERE "id" = $1', [visitId, JSON.stringify({ chargeId: row.id })]);
  await syncExtras(m, visitId);
}
