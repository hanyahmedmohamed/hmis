import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPatientProfiles1798243200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE IF NOT EXISTS "patient_profiles" ("patientId" uuid PRIMARY KEY REFERENCES "patients"("id") ON DELETE CASCADE, "allergies" text NOT NULL DEFAULT \'\', "chronic" text NOT NULL DEFAULT \'\', "medications" text NOT NULL DEFAULT \'\', "updatedBy" varchar, "updatedAt" timestamptz NOT NULL DEFAULT now())');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE IF EXISTS "patient_profiles"');
  }
}
