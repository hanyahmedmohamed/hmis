import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEnglishNames1798934400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    for (const t of ['price_list', 'service_categories', 'price_lists', 'companies']) {
      await q.query(`ALTER TABLE "${t}" ADD COLUMN IF NOT EXISTS "nameEn" varchar`);
    }
    await q.query(`UPDATE "service_categories" c SET "nameEn" = v.en
      FROM (VALUES ('أشعة','Radiology'),('تحاليل','Laboratory'),('خدمات','Services'),('أدوية','Medications'),('مستلزمات','Supplies'),('مناظير','Endoscopy'),('كلى','Nephrology'),('عيادات','Clinics'),('أتعاب أطباء','Doctor Fees'),('مستلزمات خارجي','External Supplies'),('عمليات','Surgeries'),('طوارئ وإسعاف','Emergency & Ambulance'),('رعاية مركزة','Intensive Care'),('علاج طبيعي','Physiotherapy'),('بنك دم','Blood Bank'),('باثولوجي','Pathology'),('باكدجات','Packages')) AS v(ar, en)
      WHERE c."name" = v.ar AND c."nameEn" IS NULL`);
  }
  async down(q: QueryRunner): Promise<void> {
    for (const t of ['price_list', 'service_categories', 'price_lists', 'companies']) {
      await q.query(`ALTER TABLE "${t}" DROP COLUMN IF EXISTS "nameEn"`);
    }
  }
}
