import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCompanyFee1798588800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "company_category_rules" ADD COLUMN IF NOT EXISTS "feePct" numeric(5,2) NOT NULL DEFAULT 0 CHECK ("feePct" BETWEEN 0 AND 100)');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "company_category_rules" DROP COLUMN IF EXISTS "feePct"');
  }
}
