import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddClinics1800230400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE "clinics" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL, "isActive" boolean NOT NULL DEFAULT true)');
    await q.query('CREATE UNIQUE INDEX "clinics_name_uq" ON "clinics" (lower("name"))');
    await q.query('ALTER TABLE "doctor_schedules" ADD COLUMN "clinicId" uuid REFERENCES "clinics"("id")');
    await q.query('CREATE INDEX "doctor_schedules_clinic_idx" ON "doctor_schedules" ("clinicId")');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP INDEX IF EXISTS "doctor_schedules_clinic_idx"');
    await q.query('ALTER TABLE "doctor_schedules" DROP COLUMN IF EXISTS "clinicId"');
    await q.query('DROP TABLE IF EXISTS "clinics"');
  }
}