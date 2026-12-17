import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddVisits1797984000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "visits" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "patientId" uuid NOT NULL REFERENCES "patients"("id"), "type" varchar NOT NULL, "triage" int, "complaint" varchar NOT NULL, "bp" varchar, "pulse" int, "temp" numeric(4,1), "spo2" int, "diagnosis" text, "treatment" text, "status" varchar NOT NULL DEFAULT 'waiting', "createdBy" varchar NOT NULL, "doctorEmail" varchar, "createdAt" timestamptz NOT NULL DEFAULT now())`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "visits"');
  }
}
