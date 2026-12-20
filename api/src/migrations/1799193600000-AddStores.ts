import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddStores1799193600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE "departments" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL UNIQUE, "isActive" boolean NOT NULL DEFAULT true)');
    await q.query('INSERT INTO "departments" ("name") SELECT DISTINCT trim("department") FROM "employees" WHERE trim("department") <> \'\' ON CONFLICT DO NOTHING');
    await q.query('INSERT INTO "departments" ("name") SELECT DISTINCT trim("department") FROM "inv_moves" WHERE "department" IS NOT NULL AND trim("department") <> \'\' ON CONFLICT DO NOTHING');

    await q.query('CREATE TABLE "stores" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL UNIQUE, "isMain" boolean NOT NULL DEFAULT false, "isActive" boolean NOT NULL DEFAULT true)');
    await q.query('CREATE TABLE "store_user_permissions" ("storeId" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE, "userId" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE, "actions" text[] NOT NULL DEFAULT \'{}\', PRIMARY KEY ("storeId", "userId"))');

    await q.query('CREATE TABLE "inv_categories" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL, "parentId" uuid REFERENCES "inv_categories"("id"), UNIQUE ("parentId", "name"))');
    await q.query('ALTER TABLE "inv_items" ADD COLUMN IF NOT EXISTS "code" varchar, ADD COLUMN IF NOT EXISTS "categoryId" uuid REFERENCES "inv_categories"("id"), ADD COLUMN IF NOT EXISTS "avgCost" numeric(14,4) NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS "isActive" boolean NOT NULL DEFAULT true');
    await q.query('CREATE UNIQUE INDEX "inv_items_code_uq" ON "inv_items" (upper("code")) WHERE "code" IS NOT NULL');

    await q.query(`CREATE TABLE "stock_balances" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "storeId" uuid NOT NULL REFERENCES "stores"("id"),
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id"),
      "batchNumber" varchar NOT NULL DEFAULT '',
      "expiryDate" date,
      "qty" int NOT NULL DEFAULT 0 CHECK ("qty" >= 0),
      UNIQUE ("storeId", "itemId", "batchNumber"))`);
    await q.query(`CREATE TABLE "stock_movements" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "storeId" uuid NOT NULL REFERENCES "stores"("id"),
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id"),
      "batchNumber" varchar NOT NULL DEFAULT '',
      "expiryDate" date,
      "type" varchar NOT NULL,
      "qty" int NOT NULL CHECK ("qty" <> 0),
      "unitCost" numeric(14,4),
      "refType" varchar, "refId" uuid, "note" varchar,
      "byUser" varchar NOT NULL,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query('CREATE INDEX "stock_movements_item_idx" ON "stock_movements" ("itemId", "createdAt")');
    await q.query('CREATE INDEX "stock_movements_store_idx" ON "stock_movements" ("storeId", "createdAt")');

    // نقل الأرصدة الحالية للمخزن الرئيسي
    await q.query('INSERT INTO "stores" ("name", "isMain") VALUES (\'المخزن الرئيسي\', true)');
    await q.query('INSERT INTO "stock_balances" ("storeId", "itemId", "qty") SELECT (SELECT "id" FROM "stores" WHERE "isMain"), "id", "qty" FROM "inv_items" WHERE "qty" > 0');
    await q.query('INSERT INTO "stock_movements" ("storeId", "itemId", "type", "qty", "byUser", "note") SELECT (SELECT "id" FROM "stores" WHERE "isMain"), "id", \'opening\', "qty", \'system\', \'رصيد افتتاحي\' FROM "inv_items" WHERE "qty" > 0');
    await q.query('UPDATE "inv_items" SET "avgCost" = COALESCE((SELECT "unitCost" FROM "inv_moves" m WHERE m."itemId" = "inv_items"."id" AND m."type" = \'in\' AND m."unitCost" IS NOT NULL ORDER BY m."createdAt" DESC LIMIT 1), 0)');
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "stock_movements", "stock_balances", "store_user_permissions", "stores", "departments"');
    await q.query('DROP INDEX "inv_items_code_uq"');
    await q.query('ALTER TABLE "inv_items" DROP COLUMN "code", DROP COLUMN "categoryId", DROP COLUMN "avgCost", DROP COLUMN "isActive"');
    await q.query('DROP TABLE "inv_categories"');
  }
}