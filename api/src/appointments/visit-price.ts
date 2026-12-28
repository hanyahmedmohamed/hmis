import { BadRequestException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { PricesController } from '../inventory/prices.controller';
import { syncExtras } from '../inventory/sync-extras';

export async function quoteVisit(db: DataSource, visitClassId: string, companyId: string, doctorId: string) {
  const [c] = await db.query('SELECT "name", "serviceId", "doctorId", "isActive" FROM "visit_classes" WHERE "id" = $1', [visitClassId]);
  if (!c || !c.isActive) throw new BadRequestException('تصنيف الكشف مش متاح');
  if (c.doctorId && c.doctorId !== doctorId) throw new BadRequestException('التصنيف ده خاص بدكتور تاني');
  const q = await new PricesController(db).quoteBasket([{ serviceId: c.serviceId, qty: 1 }], companyId);
  const unitPrice = q.lines[0].unitPrice;
  const medical = q.feeLines[0];
  return {
    visitClass: c.name as string,
    serviceId: c.serviceId as string,
    unitPrice,
    feePct: medical?.pct ?? 0,
    fee: Math.round((unitPrice + (medical?.amount ?? 0)) * 100) / 100,
  };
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
