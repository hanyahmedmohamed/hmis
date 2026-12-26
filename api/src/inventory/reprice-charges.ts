import { BadRequestException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { PricesController } from './prices.controller';
import { syncExtras } from './sync-extras';

// إعادة تسعير البنود غير المدفوعة بشركة جديدة، وطلبات المعمل والأشعة تظهر أو تتخبى حسب نوعها (كاش أو آجل)
// البنود المدفوعة بإيصال والملغية مبتتلمسش
export async function repriceCharges(db: DataSource, m: EntityManager, refId: string, kind: 'outpatient' | 'inpatient', companyId: string, isCash: boolean): Promise<number> {
  const rows: { id: string; serviceId: string; qty: number; description: string; labOrderId: string | null; radOrderId: string | null }[] = await m.query(
    `SELECT * FROM "patient_charges" WHERE ("visitId" = $1 OR "admissionId" = $1) AND "status" = 'unpaid' AND "invoiceId" IS NULL AND "parentId" IS NULL ORDER BY "createdAt" FOR UPDATE`,
    [refId],
  );
  const released = !isCash || kind === 'inpatient';
  const prices = new PricesController(db);
  for (const r of rows) {
    let unit: number;
    let feePct: number;
    try {
      const q = await prices.quoteBasket([{ serviceId: r.serviceId, qty: r.qty }], companyId);
      unit = q.lines[0].unitPrice;
      feePct = q.feeLines[0]?.pct ?? 0;
    } catch (e) {
      throw new BadRequestException(`${r.description}: ${(e as Error).message}`);
    }
    for (const [table, id] of [['lab_orders', r.labOrderId], ['radiology_orders', r.radOrderId]] as const) {
      if (!id) continue;
      if (!released) {
        const [o] = await m.query(`SELECT "status", "released" FROM "${table}" WHERE "id" = $1 FOR UPDATE`, [id]);
        if (o.released && o.status !== 'ordered') throw new BadRequestException(`${r.description}: القسم نفّذ الطلب، مينفعش يرجع كاش`);
      }
      await m.query(`UPDATE "${table}" SET "released" = $2 WHERE "id" = $1`, [id, released]);
    }
    await m.query('UPDATE "patient_charges" SET "companyId" = $2, "unitPrice" = $3, "feePct" = $4 WHERE "id" = $1', [r.id, companyId, unit, feePct]);
  }
  await syncExtras(m, refId);
  return rows.length;
}
