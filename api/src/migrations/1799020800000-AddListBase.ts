import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddListBase1799020800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "price_lists" ADD COLUMN IF NOT EXISTS "baseListId" uuid REFERENCES "price_lists"("id") ON DELETE SET NULL');
    await q.query('ALTER TABLE "price_lists" ADD COLUMN IF NOT EXISTS "basePct" numeric(6,2) NOT NULL DEFAULT 0 CHECK ("basePct" > -100)');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "price_lists" DROP COLUMN IF EXISTS "basePct"');
    await q.query('ALTER TABLE "price_lists" DROP COLUMN IF EXISTS "baseListId"');
  }
}
