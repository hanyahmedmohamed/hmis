import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddListCategoryRules1798848000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE IF NOT EXISTS "list_category_rules" (
      "listId" uuid NOT NULL REFERENCES "price_lists"("id") ON DELETE CASCADE,
      "category" varchar NOT NULL REFERENCES "service_categories"("name") ON UPDATE CASCADE ON DELETE CASCADE,
      "discountPct" numeric(5,2) NOT NULL DEFAULT 0 CHECK ("discountPct" BETWEEN 0 AND 100),
      "feePct" numeric(5,2) NOT NULL DEFAULT 0 CHECK ("feePct" BETWEEN 0 AND 100),
      "feeServiceId" uuid REFERENCES "price_list"("id") ON DELETE SET NULL,
      PRIMARY KEY ("listId", "category"))`);
    await q.query(`INSERT INTO "list_category_rules" ("listId", "category", "feePct", "feeServiceId")
      SELECT d."id", c."name", COALESCE(f."feePct", 0), c."feeServiceId"
      FROM "service_categories" c
      CROSS JOIN (SELECT "id" FROM "price_lists" WHERE "isDefault" LIMIT 1) d
      LEFT JOIN "category_fees" f ON f."category" = c."name"
      WHERE f."feePct" IS NOT NULL OR c."feeServiceId" IS NOT NULL
      ON CONFLICT DO NOTHING`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE IF EXISTS "list_category_rules"');
  }
}
