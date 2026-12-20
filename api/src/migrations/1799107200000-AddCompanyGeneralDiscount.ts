import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCompanyGeneralDiscount1799107200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    // خصم عام على الشركة كلها
    await q.query('ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "discountPct" numeric(5,2) NOT NULL DEFAULT 0 CHECK ("discountPct" BETWEEN 0 AND 100)');
    // خصم القسم ونسبة الخدمة عند الشركة يبقوا اختياريين: NULL = مش مكتوبة (ياخد العام / نسبة القايمة)
    await q.query('ALTER TABLE "company_category_rules" ALTER COLUMN "discountPct" DROP NOT NULL');
    await q.query('ALTER TABLE "company_category_rules" ALTER COLUMN "feePct" DROP NOT NULL');
    await q.query('ALTER TABLE "company_category_rules" ALTER COLUMN "feePct" DROP DEFAULT');
    // الأصفار القديمة كانت معناها "مش مكتوبة"
    await q.query('UPDATE "company_category_rules" SET "discountPct" = NULL WHERE "discountPct" = 0');
    await q.query('UPDATE "company_category_rules" SET "feePct" = NULL WHERE "feePct" = 0');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('UPDATE "company_category_rules" SET "discountPct" = 0 WHERE "discountPct" IS NULL');
    await q.query('UPDATE "company_category_rules" SET "feePct" = 0 WHERE "feePct" IS NULL');
    await q.query('ALTER TABLE "company_category_rules" ALTER COLUMN "feePct" SET DEFAULT 0');
    await q.query('ALTER TABLE "company_category_rules" ALTER COLUMN "feePct" SET NOT NULL');
    await q.query('ALTER TABLE "company_category_rules" ALTER COLUMN "discountPct" SET NOT NULL');
    await q.query('ALTER TABLE "companies" DROP COLUMN IF EXISTS "discountPct"');
  }
}
