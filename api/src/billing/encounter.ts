import { BadRequestException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { PricesController } from '../inventory/prices.controller';
import { syncExtras } from '../inventory/sync-extras';

// الدخول المفتوح للمريض، وإلا آخر زيارة في آخر 7 أيام
export async function openAdmission(m: EntityManager, patientId: string) {
  const [a] = await m.query(
    `SELECT a."id", a."companyId", a."listId", co."isCash" FROM "admissions" a LEFT JOIN "companies" co ON co."id" = a."companyId"
     WHERE a."patientId" = $1 AND a."dischargedAt" IS NULL FOR UPDATE OF a`,
    [patientId],
  );
  return a as { id: string; companyId: string | null; listId: string | null; isCash: boolean | null } | undefined;
}

export async function recentVisit(m: EntityManager, patientId: string) {
  const [v] = await m.query(
    `SELECT v."id", v."companyId", co."isCash" FROM "visits" v LEFT JOIN "companies" co ON co."id" = v."companyId"
     WHERE v."patientId" = $1 AND v."createdAt" > now() - interval '7 days' ORDER BY v."createdAt" DESC LIMIT 1 FOR UPDATE OF v`,
    [patientId],
  );
  return v as { id: string; companyId: string | null; isCash: boolean | null } | undefined;
}

// بينزل الخدمة على حساب المريض، ويحدد الطلب يظهر للقسم دلوقتي ولا بعد الدفع
export async function chargeOrder(
  db: DataSource, m: EntityManager, patientId: string,
  svc: { id: string; name: string; category: string },
  order: { labOrderId: string } | { radOrderId: string }, by: string,
) {
  const a = await openAdmission(m, patientId);
  const v = a ? undefined : await recentVisit(m, patientId);
  if (!a && !v) throw new BadRequestException('المريض مالوش زيارة أو دخول مفتوح، افتح زيارة الأول');
  if (v && !v.companyId) throw new BadRequestException('اختار شركة المريض في الزيارة الأول');
  const companyId = a ? a.companyId : v!.companyId;
  const listId = a && !a.companyId ? a.listId : null;
  const released = !!a || !v!.isCash;
  const quote = await new PricesController(db).quoteBasket([{ serviceId: svc.id, qty: 1 }], companyId ?? undefined, listId ?? undefined);
  const lab = 'labOrderId' in order;
  await m.query(
    `INSERT INTO "patient_charges" ("kind", "patientId", "visitId", "admissionId", "companyId", "serviceId", "category", "description", "qty", "unitPrice", "labOrderId", "radOrderId", "createdBy", "feePct")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1, $9, $10, $11, $12, $13)`,
    [a ? 'inpatient' : 'outpatient', patientId, v?.id ?? null, a?.id ?? null, companyId, svc.id, svc.category, svc.name,
      quote.lines[0].unitPrice, lab ? order.labOrderId : null, lab ? null : order.radOrderId, by, quote.feeLines[0]?.pct ?? 0],
  );
  await syncExtras(m, a?.id ?? v!.id);
  await m.query(`UPDATE "${lab ? 'lab_orders' : 'radiology_orders'}" SET "released" = $2 WHERE "id" = $1`,
    [lab ? order.labOrderId : order.radOrderId, released]);
}

// إلغاء الطلب يلغي تحميله، إلا لو اتدفع أو نزل في فاتورة
export async function cancelOrderCharge(m: EntityManager, column: 'labOrderId' | 'radOrderId', orderId: string) {
  const rows: { status: string; invoiceId: string | null; refId: string }[] = await m.query(
    `SELECT "status", "invoiceId", COALESCE("visitId", "admissionId") AS "refId" FROM "patient_charges" WHERE "${column}" = $1 AND "status" <> 'cancelled' FOR UPDATE`, [orderId]);
  if (rows.some((r) => r.status === 'paid' || r.invoiceId)) {
    throw new BadRequestException('الطلب اتدفع أو نزل في فاتورة، محتاج مرتجع');
  }
  await m.query(`UPDATE "patient_charges" SET "status" = 'cancelled' WHERE "${column}" = $1`, [orderId]);
  if (rows.length) await syncExtras(m, rows[0].refId);
}
