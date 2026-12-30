import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDoctorFees1804800000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('ALTER TABLE "patient_charges" ADD COLUMN IF NOT EXISTS "feeDoctorId" uuid REFERENCES "doctors"("id")');
    await q.query(`CREATE TABLE IF NOT EXISTS "doctor_fee_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "chargeId" uuid NOT NULL REFERENCES "patient_charges"("id"),
      "doctorId" uuid NOT NULL REFERENCES "doctors"("id"),
      "journalId" uuid NOT NULL REFERENCES "finance_records"("id"),
      "rate" numeric(7,2) NOT NULL,
      "amount" numeric(12,2) NOT NULL,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query('CREATE INDEX IF NOT EXISTS "IDX_doctor_fee_charge" ON "doctor_fee_lines" ("chargeId")');
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE IF EXISTS "doctor_fee_lines"');
    await q.query('ALTER TABLE "patient_charges" DROP COLUMN IF EXISTS "feeDoctorId"');
  }
}
