import { MigrationInterface, QueryRunner } from 'typeorm';

// كل (عيادة + نوع كشف) = خدمة في دليل الخدمات، فسعرها بيتظبط من قوايم الأسعار والشركات
export class AddClinicServices1803254400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "visit_types" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "name" varchar NOT NULL UNIQUE,
      "isActive" boolean NOT NULL DEFAULT true)`);
    await q.query(`INSERT INTO "visit_types" ("name") VALUES ('كشف'), ('استشارة'), ('جلسة'), ('زيارات متابعة'), ('تقييم (اول زيارة)'), ('كشف منزلي')`);
    await q.query(`CREATE TABLE "clinic_services" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "clinicId" uuid NOT NULL REFERENCES "clinics"("id") ON DELETE CASCADE,
      "visitTypeId" uuid NOT NULL REFERENCES "visit_types"("id") ON DELETE CASCADE,
      "serviceId" uuid NOT NULL UNIQUE REFERENCES "price_list"("id") ON DELETE CASCADE,
      "isActive" boolean NOT NULL DEFAULT true,
      UNIQUE ("clinicId", "visitTypeId"))`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "clinic_services"');
    await q.query('DROP TABLE "visit_types"');
  }
}
