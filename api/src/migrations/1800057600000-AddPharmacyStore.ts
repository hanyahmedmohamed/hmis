import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPharmacyStore1800057600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "stores" ADD COLUMN "kind" varchar NOT NULL DEFAULT 'store'`);
    await q.query(`ALTER TABLE "inv_items" ADD COLUMN "drugId" uuid UNIQUE REFERENCES "drugs"("id")`);
    await q.query(`INSERT INTO "stores" ("name", "kind") VALUES ('الصيدلية', 'pharmacy')`);

    // كل دواء يبقى صنف
    await q.query(`INSERT INTO "inv_items" ("name", "unit", "minQty", "drugId", "salePrice")
      SELECT CASE WHEN EXISTS (SELECT 1 FROM "inv_items" i WHERE i."name" = d."name") THEN d."name" || ' (دواء)' ELSE d."name" END,
             d."unit", d."reorderLevel", d."id", d."salePrice"
      FROM "drugs" d`);

    // الدفعات تبقى أرصدة في مخزن الصيدلية
    await q.query(`INSERT INTO "stock_balances" ("storeId", "itemId", "batchNumber", "expiryDate", "qty")
      SELECT (SELECT "id" FROM "stores" WHERE "kind" = 'pharmacy'), i."id", b."batchNumber", min(b."expiryDate"), sum(b."quantity")
      FROM "drug_batches" b JOIN "inv_items" i ON i."drugId" = b."drugId"
      WHERE b."quantity" > 0 GROUP BY i."id", b."batchNumber"`);
    await q.query(`INSERT INTO "stock_movements" ("storeId", "itemId", "batchNumber", "expiryDate", "type", "qty", "byUser", "note")
      SELECT "storeId", "itemId", "batchNumber", "expiryDate", 'opening', "qty", 'system', 'نقل من الصيدلية القديمة'
      FROM "stock_balances" WHERE "storeId" = (SELECT "id" FROM "stores" WHERE "kind" = 'pharmacy')`);
    await q.query(`UPDATE "inv_items" i SET "qty" = COALESCE((SELECT sum(b."qty") FROM "stock_balances" b WHERE b."itemId" = i."id"), 0) WHERE i."drugId" IS NOT NULL`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DELETE FROM "stock_movements" WHERE "note" = 'نقل من الصيدلية القديمة'`);
    await q.query(`DELETE FROM "stock_balances" WHERE "itemId" IN (SELECT "id" FROM "inv_items" WHERE "drugId" IS NOT NULL)`);
    await q.query(`DELETE FROM "inv_items" WHERE "drugId" IS NOT NULL`);
    await q.query(`DELETE FROM "stores" WHERE "kind" = 'pharmacy'`);
    await q.query(`ALTER TABLE "inv_items" DROP COLUMN "drugId"`);
    await q.query(`ALTER TABLE "stores" DROP COLUMN "kind"`);
  }
}