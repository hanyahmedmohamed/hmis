import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPriceLists1798502400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE IF NOT EXISTS "price_lists" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL UNIQUE, "isDefault" boolean NOT NULL DEFAULT false)');
    await q.query(`INSERT INTO "price_lists" ("name", "isDefault") SELECT 'القايمة الأساسية', true WHERE NOT EXISTS (SELECT 1 FROM "price_lists")`);
    await q.query('CREATE TABLE IF NOT EXISTS "list_prices" ("listId" uuid NOT NULL REFERENCES "price_lists"("id") ON DELETE CASCADE, "serviceId" uuid NOT NULL REFERENCES "price_list"("id") ON DELETE CASCADE, "price" numeric(12,2) NOT NULL CHECK ("price" >= 0), PRIMARY KEY ("listId", "serviceId"))');
    await q.query('INSERT INTO "list_prices" ("listId", "serviceId", "price") SELECT (SELECT "id" FROM "price_lists" WHERE "isDefault"), "id", "price" FROM "price_list" ON CONFLICT DO NOTHING');
    await q.query('CREATE TABLE IF NOT EXISTS "companies" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL UNIQUE, "listId" uuid NOT NULL REFERENCES "price_lists"("id"))');
    await q.query('CREATE TABLE IF NOT EXISTS "company_category_rules" ("companyId" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE, "category" varchar NOT NULL, "discountPct" numeric(5,2) NOT NULL CHECK ("discountPct" BETWEEN 0 AND 100), PRIMARY KEY ("companyId", "category"))');
    await q.query('CREATE TABLE IF NOT EXISTS "company_service_prices" ("companyId" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE, "serviceId" uuid NOT NULL REFERENCES "price_list"("id") ON DELETE CASCADE, "price" numeric(12,2) NOT NULL CHECK ("price" >= 0), PRIMARY KEY ("companyId", "serviceId"))');
    await q.query('CREATE TABLE IF NOT EXISTS "category_fees" ("category" varchar PRIMARY KEY, "feePct" numeric(5,2) NOT NULL CHECK ("feePct" BETWEEN 0 AND 100))');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE IF EXISTS "category_fees", "company_service_prices", "company_category_rules", "companies", "list_prices", "price_lists"');
  }
}
