import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddItemSetup1802908800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "inv_lookups" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "kind" varchar NOT NULL, "name" varchar NOT NULL, UNIQUE ("kind", "name"))`);
    // القيم الموجودة على الأصناف (والتصنيفات المالية اللي كانت بتظهر في الشاشة) بتتنقل للقوائم من غير ما الأصناف تتغير
    await q.query(`INSERT INTO "inv_lookups" ("kind", "name")
      SELECT DISTINCT v."kind", v."name" FROM (
        SELECT 'financial' AS "kind", "name" FROM "service_categories"
        UNION ALL SELECT 'financial', "financialCategory" FROM "inv_items"
        UNION ALL SELECT 'pricing', "pricingCategory" FROM "inv_items"
        UNION ALL SELECT 'unit', "unit" FROM "inv_items"
        UNION ALL SELECT 'unit', "bigUnit" FROM "inv_items"
        UNION ALL SELECT 'unit', unnest(ARRAY['كيلو','جرام','لتر','علبة','شريط','قرص','أمبول','فيال','زجاجة','كرتونة','قطعة'])
        UNION ALL SELECT 'manufacturer', "manufacturer" FROM "inv_items"
      ) v WHERE trim(COALESCE(v."name", '')) <> ''`);
    await q.query(`CREATE TABLE "inv_item_suppliers" (
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id") ON DELETE CASCADE,
      "supplierId" uuid NOT NULL REFERENCES "inv_suppliers"("id") ON DELETE CASCADE,
      "purchasePrice" numeric(14,4) CHECK ("purchasePrice" >= 0),
      PRIMARY KEY ("itemId", "supplierId"))`);
    await q.query(`INSERT INTO "inv_item_suppliers" ("itemId", "supplierId") SELECT "id", "supplierId" FROM "inv_items" WHERE "supplierId" IS NOT NULL`);
    await q.query(`CREATE TABLE "store_items" (
      "storeId" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id") ON DELETE CASCADE,
      "minQty" int NOT NULL DEFAULT 0 CHECK ("minQty" >= 0),
      "maxQty" int CHECK ("maxQty" >= "minQty"),
      PRIMARY KEY ("storeId", "itemId"))`);
    await q.query(`CREATE TABLE "store_financial_categories" (
      "storeId" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
      "lookupId" uuid NOT NULL REFERENCES "inv_lookups"("id"),
      PRIMARY KEY ("storeId", "lookupId"))`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "store_financial_categories", "store_items", "inv_item_suppliers", "inv_lookups"');
  }
}
