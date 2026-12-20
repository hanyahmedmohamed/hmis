import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCategoryBasePct1799107200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "list_category_rules" ADD COLUMN IF NOT EXISTS "basePct" numeric(6,2) CHECK ("basePct" > -100)');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "list_category_rules" DROP COLUMN IF EXISTS "basePct"');
  }
}
