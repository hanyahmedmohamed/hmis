import { MigrationInterface, QueryRunner } from 'typeorm';

// كل تصنيف كشف = خدمة في دليل الخدمات، فسعره بيتظبط من قوايم الأسعار والشركات
export class AddVisitClasses1803168000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "visit_classes" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "name" varchar NOT NULL,
      "serviceId" uuid NOT NULL UNIQUE REFERENCES "price_list"("id") ON DELETE CASCADE,
      "doctorId" uuid REFERENCES "doctors"("id") ON DELETE CASCADE,
      "isActive" boolean NOT NULL DEFAULT true)`);
    await q.query(`CREATE UNIQUE INDEX "visit_classes_name_uq" ON "visit_classes" ("name", COALESCE("doctorId"::text, ''))`);
    for (const name of ['عيادات', 'خاص', 'طوارئ']) {
      await q.query(`INSERT INTO "price_list" ("code", "name", "category", "price")
        VALUES ('VK-' || upper(substr(gen_random_uuid()::text, 1, 8)), $1, 'عيادات', 0) ON CONFLICT ("name") DO NOTHING`, ['كشف ' + name]);
      await q.query('INSERT INTO "visit_classes" ("name", "serviceId") SELECT $1::varchar, "id" FROM "price_list" WHERE "name" = $2', [name, 'كشف ' + name]);
    }
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "visit_classes"');
  }
}
