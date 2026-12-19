import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddServiceCategories1798761600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE IF NOT EXISTS "service_categories" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL UNIQUE, "feeServiceId" uuid REFERENCES "price_list"("id") ON DELETE SET NULL)');
    await q.query(`INSERT INTO "service_categories" ("name")
      SELECT DISTINCT c FROM (
        SELECT "category" AS c FROM "price_list"
        UNION SELECT "category" FROM "company_category_rules"
        UNION SELECT "category" FROM "category_fees"
        UNION SELECT "category" FROM "package_items"
        UNION SELECT unnest(ARRAY['أشعة','تحاليل','خدمات','أدوية','مستلزمات','مناظير','كلى','عيادات','أتعاب أطباء','مستلزمات خارجي','عمليات','طوارئ وإسعاف','رعاية مركزة','علاج طبيعي','بنك دم','باثولوجي','باكدجات'])
      ) t WHERE c IS NOT NULL ON CONFLICT DO NOTHING`);
    for (const t of ['price_list', 'company_category_rules', 'category_fees', 'package_items']) {
      await q.query(`ALTER TABLE "${t}" ADD CONSTRAINT "${t}_category_fk" FOREIGN KEY ("category") REFERENCES "service_categories"("name") ON UPDATE CASCADE`);
    }
  }
  async down(q: QueryRunner): Promise<void> {
    for (const t of ['price_list', 'company_category_rules', 'category_fees', 'package_items']) {
      await q.query(`ALTER TABLE "${t}" DROP CONSTRAINT IF EXISTS "${t}_category_fk"`);
    }
    await q.query('DROP TABLE IF EXISTS "service_categories"');
  }
}
