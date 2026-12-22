import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddVisitClinic1800316800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "visits" ADD COLUMN IF NOT EXISTS "clinicId" uuid REFERENCES "clinics"("id")');
    await q.query('CREATE INDEX IF NOT EXISTS "visits_clinic_idx" ON "visits" ("clinicId")');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP INDEX IF EXISTS "visits_clinic_idx"');
    await q.query('ALTER TABLE "visits" DROP COLUMN IF EXISTS "clinicId"');
  }
}
