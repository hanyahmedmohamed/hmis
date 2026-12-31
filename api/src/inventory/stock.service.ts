import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

export type StoreAction = 'view' | 'request' | 'receive' | 'issue' | 'transfer' | 'return' | 'count' | 'approve';
export const STORE_ACTIONS: StoreAction[] = ['view', 'request', 'receive', 'issue', 'transfer', 'return', 'count', 'approve'];



export interface MoveLine {
  storeId: string;
  itemId: string;
  qty: number; // موجب = دخول، سالب = خروج
  type: string; // receipt | issue | transfer_in | transfer_out | return_in | return_out | adjust
  batchNumber?: string;
  expiryDate?: string | null;
  unitCost?: number | null;
  refType?: string;
  refId?: string;
  note?: string;
  byUser: string;
}

@Injectable()
export class StockService {
  constructor(private db: DataSource) {}

  async assertAccess(user: { email: string; role: string }, storeId: string, action: StoreAction, m: DataSource | EntityManager = this.db) {
    if (user.role === 'admin') return;
    const r = await m.query(
      'SELECT 1 FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1 AND p."storeId" = $2 AND $3 = ANY(p."actions")',
      [user.email, storeId, action],
    );
    if (!r.length) throw new ForbiddenException('مفيش صلاحية على المخزن ده');
  }

  // لازم تتنادى جوه transaction. بترجع رقم التشغيلة اللي الحركة اتسجلت عليها
  async move(m: EntityManager, l: MoveLine) {
    if (!Number.isInteger(l.qty) || l.qty === 0) throw new BadRequestException('الكمية غلط');
    let batch = l.batchNumber ?? '';
    // كل إضافة جديدة ليها تشغيلة لوحدها، عشان تاريخ صلاحيتها ميتلخبطش مع القديم
    if (l.qty > 0 && (l.type === 'receipt' || (l.type === 'adjust' && l.refType === 'stock_adjustment' && !batch))) {
      const [seq] = await m.query(`SELECT nextval('stock_batch_seq') AS "n"`);
      batch = `B-${String(seq.n).padStart(6, '0')}`;
    }
    if (l.type === 'receipt' && !l.expiryDate) {
      const [it] = await m.query('SELECT "name", "hasExpiry" FROM "inv_items" WHERE "id" = $1', [l.itemId]);
      if (it?.hasExpiry) throw new BadRequestException(`الصنف "${it.name}" لازم له تاريخ انتهاء صلاحية`);
    }
    try {
      if (l.qty > 0) {
        await m.query(
          `INSERT INTO "stock_balances" ("storeId", "itemId", "batchNumber", "expiryDate", "qty") VALUES ($1, $2, $3, $4::date, $5)
           ON CONFLICT ("storeId", "itemId", "batchNumber") DO UPDATE SET "qty" = "stock_balances"."qty" + $5, "expiryDate" = COALESCE("stock_balances"."expiryDate", $4::date)`,
          [l.storeId, l.itemId, batch, l.expiryDate ?? null, l.qty],
        );
      } else {
        // الصرف لازم UPDATE: Postgres بيطبق CHECK (qty >= 0) على صف الـ INSERT السالب قبل ON CONFLICT
        const done = await m.query(
          `WITH u AS (UPDATE "stock_balances" SET "qty" = "qty" + $4 WHERE "storeId" = $1 AND "itemId" = $2 AND "batchNumber" = $3 RETURNING 1) SELECT * FROM u`,
          [l.storeId, l.itemId, batch, l.qty],
        );
        if (!done.length) throw new BadRequestException('الرصيد مش كفاية');
      }
    } catch (e) {
      if ((e as { code?: string }).code === '23514') throw new BadRequestException('الرصيد مش كفاية');
      throw e;
    }
    const isReceipt = l.type === 'receipt' && l.qty > 0 && l.unitCost != null;
    await m.query(
      `UPDATE "inv_items" SET
         "avgCost" = CASE WHEN $4::boolean AND "qty" + $2 > 0 THEN round(("qty" * "avgCost" + $2 * $3::numeric) / ("qty" + $2), 4) ELSE "avgCost" END,
         "qty" = "qty" + $2 WHERE "id" = $1`,
      [l.itemId, l.qty, l.unitCost ?? 0, isReceipt],
    );
    // صنف من غير سعر بيع بياخد سعره من شرايح التسعير حسب تكلفة الإضافة
    if ((isReceipt || l.type === 'consign_in') && l.unitCost! > 0) {
      await m.query(
        `UPDATE "inv_items" i SET "salePrice" = round(CASE WHEN t."kind" = 'markup' THEN $2::numeric * (1 + t."pct" / 100) ELSE $2::numeric * t."pct" / 100 END, 2)
         FROM (SELECT "pct", "kind" FROM "pricing_tiers" WHERE "fromCost" <= $2::numeric AND ("toCost" IS NULL OR $2::numeric < "toCost") ORDER BY "fromCost" DESC LIMIT 1) t
         WHERE i."id" = $1 AND i."salePrice" = 0 AND i."drugId" IS NULL AND COALESCE(i."itemType", '') <> 'drug'`,
        [l.itemId, l.unitCost]);
    }
    await m.query(
      'INSERT INTO "stock_movements" ("storeId", "itemId", "batchNumber", "expiryDate", "type", "qty", "unitCost", "refType", "refId", "note", "byUser") VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9::uuid, $10, $11)',
      [l.storeId, l.itemId, batch, l.expiryDate ?? null, l.type, l.qty, l.unitCost ?? null, l.refType ?? null, l.refId ?? null, l.note ?? null, l.byUser],
    );
    return batch;
  }

  // رسالة توضح الرصيد فين: المتاح في المخزن ده، والمنتهي، والموجود في مخازن تانية
  // مفيش صنف يدخل المخزن من غير سعر بيع (الخطأ بيلغي الإضافة كلها)
  async assertPriced(m: EntityManager, itemId: string) {
    const [i] = await m.query('SELECT "name", "salePrice", ("drugId" IS NOT NULL OR COALESCE("itemType", \'\') = \'drug\') AS "isDrug" FROM "inv_items" WHERE "id" = $1', [itemId]);
    if (!i || Number(i.salePrice) > 0) return;
    throw new BadRequestException(i.isDrug
      ? `الدوا "${i.name}" ملوش سعر بيع، اكتب سعر البيع الأول`
      : `المستلزم "${i.name}" متسعّرش، اتأكد من التكلفة وشرائح التسعير`);
  }

  private async shortage(m: EntityManager, storeId: string, itemId: string, want: number, available: number) {
    const rows: { id: string; store: string; valid: number; expired: number }[] = await m.query(
      `SELECT s."id", s."name" AS "store",
          COALESCE(sum(b."qty") FILTER (WHERE b."expiryDate" IS NULL OR b."expiryDate" >= current_date), 0)::int AS "valid",
          COALESCE(sum(b."qty") FILTER (WHERE b."expiryDate" < current_date), 0)::int AS "expired"
        FROM "stores" s LEFT JOIN "stock_balances" b ON b."storeId" = s."id" AND b."itemId" = $1
        GROUP BY s."id", s."name" ORDER BY s."name"`, [itemId]);
    const [item] = await m.query('SELECT "name" FROM "inv_items" WHERE "id" = $1', [itemId]);
    const here = rows.find((r) => r.id === storeId);
    const others = rows.filter((r) => r.id !== storeId && r.valid > 0).map((r) => `${r.store}: ${r.valid}`);
    return `الرصيد مش كفاية للصنف "${item?.name}" في "${here?.store}": المطلوب ${want} والمتاح ${available}`
      + (here?.expired ? ` (فيه ${here.expired} منتهي الصلاحية)` : '')
      + (others.length ? `. موجود في: ${others.join('، ')}` : '. ومفيش رصيد صالح في مخازن تانية');
  }

  // صرف بنظام FEFO: الأقرب انتهاءً الأول، ويتخطى المنتهي
  async issueFefo(m: EntityManager, l: Omit<MoveLine, 'qty' | 'batchNumber' | 'expiryDate'> & { qty: number }) {
    let left = l.qty;
    const rows: { batchNumber: string; expiryDate: string | null; qty: number }[] = await m.query(
      `SELECT "batchNumber", "expiryDate", "qty" FROM "stock_balances"
       WHERE "storeId" = $1 AND "itemId" = $2 AND "qty" > 0 AND ("expiryDate" IS NULL OR "expiryDate" >= current_date)
       ORDER BY "expiryDate" NULLS LAST, "batchNumber" FOR UPDATE`,
      [l.storeId, l.itemId],
    );
    for (const r of rows) {
      if (left <= 0) break;
      const take = Math.min(left, r.qty);
      await this.move(m, { ...l, qty: -take, batchNumber: r.batchNumber, expiryDate: r.expiryDate });
      left -= take;
    }
    if (left > 0) throw new BadRequestException(await this.shortage(m, l.storeId, l.itemId, l.qty, l.qty - left));
  }
}