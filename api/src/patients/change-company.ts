import { BadRequestException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { fromCents } from '../common/rules';
import { repriceCharges } from '../inventory/reprice-charges';
import type { Segment } from '../wards/stay';
import { dayLines, operationSnapshot } from '../wards/stay-pricing';
import type { OperationSnapshot } from '../wards/ward.entity';

// تغيير شركة المريض: الزيارات الحالية (منتظرة أو آخر 7 أيام) والدخول المفتوح بيتعاد تسعيرهم
// الفواتير اللي طلعت والبنود المدفوعة والملغية بتفضل زي ما هي
export async function changeCompany(db: DataSource, m: EntityManager, patientId: string, companyId: string) {
  const [co] = await m.query('SELECT "isCash" FROM "companies" WHERE "id" = $1', [companyId]);
  if (!co) throw new BadRequestException('الشركة مش موجودة');
  let repriced = 0;
  let paid = 0;

  const countPaid = async (refId: string) => {
    const [r] = await m.query(`SELECT count(*)::int AS "n" FROM "patient_charges" WHERE ("visitId" = $1 OR "admissionId" = $1) AND "status" = 'paid'`, [refId]);
    paid += r.n;
  };

  const visits: { id: string }[] = await m.query(
    `SELECT "id" FROM "visits" WHERE "patientId" = $1 AND ("status" = 'waiting' OR "createdAt" > now() - interval '7 days') FOR UPDATE`,
    [patientId],
  );
  for (const v of visits) {
    repriced += await repriceCharges(db, m, v.id, 'outpatient', companyId, co.isCash);
    await countPaid(v.id);
    await m.query('UPDATE "visits" SET "companyId" = $2 WHERE "id" = $1', [v.id, companyId]);
  }

  const [a]: { id: string; bedId: string; segments: Segment[] | null; operation: OperationSnapshot[] | null }[] = await m.query(
    'SELECT "id", "bedId", "segments", "operation" FROM "admissions" WHERE "patientId" = $1 AND "dischargedAt" IS NULL FOR UPDATE',
    [patientId],
  );
  if (a) {
    repriced += await repriceCharges(db, m, a.id, 'inpatient', companyId, co.isCash);
    await countPaid(a.id);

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
  return { repriced, paid, admission: !!a };
}
