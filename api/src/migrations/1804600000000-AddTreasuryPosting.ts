import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTreasuryPosting1804600000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('ALTER TABLE "finance_records" ADD COLUMN IF NOT EXISTS "postedId" uuid REFERENCES "finance_records"("id")');
  }
  async down(q: QueryRunner) {
    await q.query('ALTER TABLE "finance_records" DROP COLUMN IF EXISTS "postedId"');
  }
}
