import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDesk1802736000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('ALTER TABLE "visits" ADD COLUMN "assignedDoctorId" uuid');
    await q.query(`ALTER TABLE "patient_charges" ADD COLUMN "discountPct" numeric(5,2) NOT NULL DEFAULT 0, ADD COLUMN "discountReason" varchar, ADD COLUMN "discountBy" varchar,
      ADD COLUMN "approvalStatus" varchar, ADD COLUMN "approvalNo" varchar, ADD COLUMN "approvalBy" varchar`);
    await q.query('CREATE TABLE "followups" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "patientId" uuid NOT NULL REFERENCES "patients"("id"), "note" text NOT NULL, "createdBy" varchar NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now())');
    await q.query('CREATE TABLE "doctor_leaves" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "doctorId" uuid NOT NULL REFERENCES "doctors"("id") ON DELETE CASCADE, "fromDate" date NOT NULL, "toDate" date NOT NULL, "reason" varchar NOT NULL, "createdBy" varchar NOT NULL)');
    await q.query(`CREATE TABLE "stay_reservations" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "patientId" uuid NOT NULL REFERENCES "patients"("id"), "date" date NOT NULL, "note" varchar NOT NULL, "status" varchar NOT NULL DEFAULT 'booked', "createdBy" varchar NOT NULL)`);
  }

  async down(q: QueryRunner) {
    await q.query('DROP TABLE "stay_reservations", "doctor_leaves", "followups"');
    await q.query('ALTER TABLE "patient_charges" DROP COLUMN "discountPct", DROP COLUMN "discountReason", DROP COLUMN "discountBy", DROP COLUMN "approvalStatus", DROP COLUMN "approvalNo", DROP COLUMN "approvalBy"');
    await q.query('ALTER TABLE "visits" DROP COLUMN "assignedDoctorId"');
  }
}
