import { MigrationInterface, QueryRunner } from 'typeorm';

// محتويات الباكدج مربوطة بالخدمات، وسطور الخدمة الطبية وخصم الباكدج بتتعلق بالبند الأصلي
export class AddChargeExtras1802217600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "package_items" ADD COLUMN "serviceId" uuid REFERENCES "price_list"("id") ON DELETE CASCADE');
    await q.query('ALTER TABLE "patient_charges" ADD COLUMN "feePct" numeric(5,2) NOT NULL DEFAULT 0');
    await q.query('ALTER TABLE "patient_charges" ADD COLUMN "parentId" uuid REFERENCES "patient_charges"("id") ON DELETE CASCADE');
    await q.query('ALTER TABLE "patient_charges" ADD COLUMN "packageChargeId" uuid REFERENCES "patient_charges"("id") ON DELETE CASCADE');
    await q.query('ALTER TABLE "patient_charges" ALTER COLUMN "serviceId" DROP NOT NULL');
    // خصم الباكدج سطر بالسالب
    await q.query('ALTER TABLE "patient_charges" DROP CONSTRAINT IF EXISTS "patient_charges_unitPrice_check"');
    await q.query('ALTER TABLE "patient_charges" ADD CONSTRAINT "patient_charges_unitPrice_check" CHECK ("unitPrice" >= 0 OR "parentId" IS NOT NULL)');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DELETE FROM "patient_charges" WHERE "parentId" IS NOT NULL');
    await q.query('ALTER TABLE "patient_charges" DROP CONSTRAINT "patient_charges_unitPrice_check"');
    await q.query('ALTER TABLE "patient_charges" ADD CONSTRAINT "patient_charges_unitPrice_check" CHECK ("unitPrice" >= 0)');
    await q.query('ALTER TABLE "patient_charges" ALTER COLUMN "serviceId" SET NOT NULL');
    await q.query('ALTER TABLE "patient_charges" DROP COLUMN "packageChargeId", DROP COLUMN "parentId", DROP COLUMN "feePct"');
    await q.query('ALTER TABLE "package_items" DROP COLUMN "serviceId"');
  }
}
