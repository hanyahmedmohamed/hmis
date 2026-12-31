import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { toCents } from '../common/rules';

export interface BillLine { description: string; quantity: number; unitCents: number; serviceId?: string | null; id?: string; parentId?: string | null; category?: string; feeOf?: string; copayType?: string | null; copayValue?: string | null; excluded?: boolean }
type Ref = { admissionId: string } | { visitId: string };
type Row = { excluded?: boolean; category?: string; copayType?: string | null; copayValue?: string | null; serviceId?: string | null; parentId?: string | null; id: string; description: string; qty: number; price: string };

const toLine = (r: Row): BillLine => ({ description: r.description, quantity: r.qty, unitCents: toCents(r.price), serviceId: r.serviceId, id: r.id, parentId: r.parentId, category: r.category, excluded: r.excluded, copayType: r.copayType, copayValue: r.copayValue,
  feeOf: r.parentId && Number(r.price) > 0 ? r.parentId : undefined });

// كل اللي اتحمل على الدخول أو الزيارة: الخدمات، وأدوية ومستلزمات المخزن، وروشتات الزيارة
// billed = true بيرجع اللي نزل في فاتورة قبل كده (لعرض حساب مريض خرج)
export async function patientItems(m: EntityManager, ref: Ref, billed = false) {
  const isAdmission = 'admissionId' in ref;
  const col = isAdmission ? '"admissionId"' : '"visitId"';
  const id = isAdmission ? ref.admissionId : ref.visitId;

  // الخارجي الكاش بيتحصل بإيصال، فخدماته مبتنزلش في فاتورة
  const charges: Row[] = await m.query(
    `SELECT c."id", c."category", c."copayType", c."copayValue", c."parentId", c."serviceId", c."description", c."qty", c."unitPrice" AS "price" FROM "patient_charges" c
     LEFT JOIN "companies" co ON co."id" = c."companyId"
     WHERE c.${col} = $1 AND c."status" = 'unpaid' AND c."invoiceId" IS ${billed ? 'NOT NULL' : 'NULL'}
       ${isAdmission ? '' : 'AND NOT co."isCash"'}
     ORDER BY c."createdAt" FOR UPDATE OF c`,
    [id],
  );
  const qty = billed ? 'l."invoicedQty"' : 'l."dispensedQty" - l."returnedQty" - l."invoicedQty"';
  const supplies: (Row & { drug: boolean })[] = await m.query(
    `SELECT l."id", CASE WHEN i."drugId" IS NULL THEN 'مستلزمات' ELSE 'أدوية' END AS "category", i."name" AS "description", ${qty} AS "qty", COALESCE(l."unitPrice", i."salePrice") AS "price", (i."drugId" IS NOT NULL) AS "drug", i."excluded"
     FROM "patient_order_lines" l JOIN "patient_orders" o ON o."id" = l."orderId" JOIN "inv_items" i ON i."id" = l."itemId"
     WHERE o.${col} = $1 AND ${qty} > 0 ORDER BY i."name" FOR UPDATE OF l`,
    [id],
  );
  // المستهلك من عهد الأطباء على المريض بيتحاسب مع المستلزمات
  const custody: Row[] = await m.query(
    `SELECT s."id", CASE WHEN i."drugId" IS NULL THEN 'مستلزمات' ELSE 'أدوية' END AS "category", i."name" AS "description", s."qty", COALESCE(s."unitPrice", i."salePrice") AS "price", i."excluded"
     FROM "custody_settlements" s JOIN "custody_lines" l ON l."id" = s."lineId" JOIN "inv_items" i ON i."id" = l."itemId"
     WHERE s.${col} = $1 AND s."type" = 'consume' AND s."status" = 'done' AND s."invoiceId" IS ${billed ? 'NOT NULL' : 'NULL'}
     ORDER BY i."name" FOR UPDATE OF s`,
    [id],
  );
  const rx: (Row & { rxId: string })[] = isAdmission
    ? []
    : await m.query(
        `SELECT it."id" AS "id", p."id" AS "rxId", 'أدوية' AS "category", d."name" AS "description", it."quantity" AS "qty", COALESCE(it."unitPrice", d."salePrice") AS "price"
         FROM "prescriptions" p JOIN "prescription_items" it ON it."prescriptionId" = p."id" JOIN "drugs" d ON d."id" = it."drugId"
         WHERE p."visitId" = $1 AND p."status" = 'dispensed' AND p."invoiceId" IS ${billed ? 'NOT NULL' : 'NULL'} FOR UPDATE OF p`,
        [id],
      );

  return {
    charges: charges.map(toLine),
    supplies: [...supplies, ...custody].map(toLine),
    rx: rx.map(toLine),
    async markBilled(invoiceId: string) {
      // صنف من غير سعر بيع مينفعش ينزل في الفاتورة بصفر (الخطأ هنا بيلغي الفاتورة كلها)
      const free = [...supplies, ...custody, ...rx].filter((r) => !Number(r.price)).map((r) => r.description);
      if (free.length) throw new BadRequestException(`أصناف من غير سعر بيع، سعّرها الأول: ${[...new Set(free)].join('، ')}`);
      await m.query('UPDATE "patient_charges" SET "invoiceId" = $2 WHERE "id" = ANY($1::uuid[])', [charges.map((r) => r.id), invoiceId]);
      await m.query('UPDATE "patient_order_lines" SET "invoicedQty" = "dispensedQty" - "returnedQty" WHERE "id" = ANY($1::uuid[])', [supplies.map((r) => r.id)]);
      await m.query('UPDATE "custody_settlements" SET "invoiceId" = $2 WHERE "id" = ANY($1::uuid[])', [custody.map((r) => r.id), invoiceId]);
      await m.query('UPDATE "prescriptions" SET "invoiceId" = $2 WHERE "id" = ANY($1::uuid[])', [rx.map((r) => r.rxId), invoiceId]);
    },
  };
}
