import { BadRequestException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { fromCents } from '../common/rules';
import { rebook } from '../appointments/visit-price';
import { repriceCharges } from '../inventory/reprice-charges';
import type { Segment } from '../wards/stay';
import { dayLines, operationSnapshot } from '../wards/stay-pricing';
import type { OperationSnapshot } from '../wards/ward.entity';

// تغيير شركة المريض أو نسبة تحمّله: الزيارات الحالية (منتظرة أو آخر 7 أيام) والدخول المفتوح والمواعيد الجاية
// copayPct = null معناها التحمّل حسب عقد الشركة
// الفواتير اللي طلعت والبنود المدفوعة والملغية بتفضل زي ما هي
export async function changeCompany(db: DataSource, m: EntityManager, patientId: string, companyId: string, copayPct: number | null = null) {
  const [co] = await m.query('SELECT "isCash" FROM "companies" WHERE "id" = $1', [companyId]);
  if (!co) throw new BadRequestException('الشركة مش موجودة');
  let repriced = 0;
  let paid = 0;
  let invoiced = 0;

  const countPaid = async (refId: string) => {
    const [r] = await m.query(
      `SELECT count(*) FILTER (WHERE "status" = 'paid')::int AS "paid", count(*) FILTER (WHERE "status" = 'unpaid' AND "invoiceId" IS NOT NULL)::int AS "invoiced"
       FROM "patient_charges" WHERE ("visitId" = $1 OR "admissionId" = $1) AND "parentId" IS NULL`, [refId]);
    paid += r.paid;
    invoiced += r.invoiced;
  };
  // التحمّل الخاص اللي كان على بند بعينه بيتشال، عشان التعاقد الجديد يمشي على كل البنود المفتوحة
  const clearLineCopay = (refId: string) => m.query(
    `UPDATE "patient_charges" SET "copayType" = NULL, "copayValue" = NULL, "copayBy" = NULL
     WHERE ("visitId" = $1 OR "admissionId" = $1) AND "status" = 'unpaid' AND "invoiceId" IS NULL`, [refId]);

  const visits: { id: string; companyId: string | null; booking: Record<string, any> | null }[] = await m.query(
    `SELECT "id", "companyId", "booking" FROM "visits" WHERE "patientId" = $1 AND ("status" = 'waiting' OR "createdAt" > now() - interval '7 days') FOR UPDATE`,
    [patientId],
  );
  for (const v of visits) {
    // لو الشركة هي هي، النسبة بس اللي بتتغير والأسعار بتفضل
    if (v.companyId !== companyId) repriced += await repriceCharges(db, m, v.id, 'outpatient', companyId, co.isCash);
    await clearLineCopay(v.id);
    await countPaid(v.id);
    let booking = v.booking;
    if (booking?.clinicId && booking.visitTypeId && !booking.chargeId) booking = await rebook(db, booking, companyId, copayPct);
    else if (booking) booking = { ...booking, companyId, copayPct };
    await m.query('UPDATE "visits" SET "companyId" = $2, "copayPct" = $3, "booking" = $4::jsonb WHERE "id" = $1',
      [v.id, companyId, copayPct, booking ? JSON.stringify(booking) : null]);
  }

  const appointments: { id: string; booking: Record<string, any> }[] = await m.query(
    `SELECT "id", "booking" FROM "appointments" WHERE "patientId" = $1 AND "status" = 'booked' AND "booking" IS NOT NULL
       AND ("startsAt" AT TIME ZONE 'Africa/Cairo')::date >= (now() AT TIME ZONE 'Africa/Cairo')::date FOR UPDATE`,
    [patientId],
  );
  for (const x of appointments) {
    await m.query('UPDATE "appointments" SET "booking" = $2::jsonb WHERE "id" = $1', [x.id, JSON.stringify(await rebook(db, x.booking, companyId, copayPct))]);
  }

  const [a]: { id: string; companyId: string | null; bedId: string; segments: Segment[] | null; operation: OperationSnapshot[] | null }[] = await m.query(
    'SELECT "id", "companyId", "bedId", "segments", "operation" FROM "admissions" WHERE "patientId" = $1 AND "dischargedAt" IS NULL FOR UPDATE',
    [patientId],
  );
  if (a) {
    await clearLineCopay(a.id);
    await m.query('UPDATE "admissions" SET "copayPct" = $2, "categoryCopay" = NULL, "maxCompanyType" = NULL, "maxCompanyValue" = NULL WHERE "id" = $1', [a.id, copayPct]);
  }
  if (a && a.companyId !== companyId) {
    repriced += await repriceCharges(db, m, a.id, 'inpatient', companyId, co.isCash);

    const segments: Segment[] = [];
    for (const [i, s] of (a.segments ?? []).entries()) {
      // آخر فترة هي سرير المريض الحالي. الفترات القديمة اللي قبلها مفيهاش bedId فبنعرف السرير من اسمه،
      // والدخول المنقول من النظام القديم متسجل باسم "سرير رقم" بس
      let bedId: string | undefined = i === a.segments!.length - 1 ? a.bedId : s.bedId;
      if (!bedId) {
        const found: { id: string }[] = await m.query(
          `SELECT b."id" FROM "beds" b JOIN "rooms" r ON r."id" = b."roomId" JOIN "floors" f ON f."id" = r."floorId"
           WHERE f."name" || ' / ' || r."name" || ' / سرير ' || b."number" = $1 OR 'سرير ' || b."number" = $1`,
          [s.label],
        );
        // لو الرقم متكرر في أكتر من غرفة منخمنش
        if (found.length === 1) bedId = found[0].id;
      }
      if (!bedId) throw new BadRequestException(`مش قادر أحدد سرير فترة إقامة قديمة: ${s.label}`);
      segments.push({ from: s.from, ...(await dayLines(db, bedId, companyId, null)) });
    }
    // السعر بس بيتغير، والخدمات والحدود زي ما اتسجلت
    const operation = a.operation ? await Promise.all(a.operation.map(async (o) => ({ ...o, priceCents: (await operationSnapshot(db, o.serviceId, companyId, null)).priceCents }))) : null;
    const daily = segments.at(-1)?.lines.reduce((sum, l) => sum + l.qty * l.unitCents, 0);

    await m.query(
      `UPDATE "admissions" SET "companyId" = $2, "listId" = NULL, "segments" = $3::jsonb, "operation" = $4::jsonb,
         "dailyRate" = COALESCE($5::numeric, "dailyRate") WHERE "id" = $1`,
      [a.id, companyId, a.segments ? JSON.stringify(segments) : null, operation ? JSON.stringify(operation) : null, daily === undefined ? null : fromCents(daily)],
    );
  }
  if (a) await countPaid(a.id);
  return { repriced, paid, invoiced, appointments: appointments.length, admission: !!a };
}
