import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddClaimCollection1797724800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "insurerCollectedAt" date');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "invoices" DROP COLUMN IF EXISTS "insurerCollectedAt"');
  }
}
