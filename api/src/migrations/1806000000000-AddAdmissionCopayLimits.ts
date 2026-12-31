import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAdmissionCopayLimits1806000000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "admissions"
      ADD COLUMN IF NOT EXISTS "categoryCopay" jsonb,
      ADD COLUMN IF NOT EXISTS "maxCompanyType" varchar CHECK ("maxCompanyType" IN ('pct', 'amount')),
      ADD COLUMN IF NOT EXISTS "maxCompanyValue" numeric(12,2) CHECK ("maxCompanyValue" >= 0)`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "admissions" DROP COLUMN "categoryCopay", DROP COLUMN "maxCompanyType", DROP COLUMN "maxCompanyValue"');
  }
}
