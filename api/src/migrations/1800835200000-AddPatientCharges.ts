import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPatientCharges1800835200000 implements MigrationInterface {
  name = 'AddPatientCharges1800835200000';

  async up(q: QueryRunner): Promise<void> {
    // ط§ظ„ط¯ط§ظپط¹ ط¹ظ„ظ‰ ط§ظ„ط²ظٹط§ط±ط© ط§ظ„ط®ط§ط±ط¬ظٹ: companyId ظپط§ط¶ظٹ = ظƒط§ط´
    await q.query('ALTER TABLE "visits" ADD COLUMN IF NOT EXISTS "companyId" uuid REFERENCES "companies"("id")');

    // ط±ط¨ط· ط§ظ„طھط­ظ„ظٹظ„ ظˆط§ظ„ط£ط´ط¹ط© ط¨ط®ط¯ظ…ط© ظ…ظ† ظ‚ط§ظٹظ…ط© ط§ظ„ط£ط³ط¹ط§ط±
    await q.query('ALTER TABLE "lab_tests" ADD COLUMN IF NOT EXISTS "serviceId" uuid UNIQUE REFERENCES "price_list"("id")');
    await q.query('ALTER TABLE "lab_orders" ADD COLUMN IF NOT EXISTS "released" boolean NOT NULL DEFAULT true');
    await q.query('ALTER TABLE "radiology_orders" ADD COLUMN IF NOT EXISTS "released" boolean NOT NULL DEFAULT true');
    await q.query('ALTER TABLE "radiology_orders" ADD COLUMN IF NOT EXISTS "serviceId" uuid REFERENCES "price_list"("id")');

    await q.query(`CREATE TABLE IF NOT EXISTS "receipts" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "number" varchar NOT NULL UNIQUE,
      "kind" varchar NOT NULL CHECK ("kind" IN ('payment', 'deposit', 'refund')),
      "patientId" uuid NOT NULL REFERENCES "patients"("id"),
      "admissionId" uuid REFERENCES "admissions"("id"),
      "amount" numeric(12,2) NOT NULL CHECK ("amount" > 0),
      "createdBy" varchar NOT NULL,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query('CREATE SEQUENCE IF NOT EXISTS receipt_seq START 1');

    await q.query(`CREATE TABLE IF NOT EXISTS "patient_charges" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "kind" varchar NOT NULL CHECK ("kind" IN ('outpatient', 'inpatient')),
      "patientId" uuid NOT NULL REFERENCES "patients"("id"),
      "visitId" uuid REFERENCES "visits"("id"),
      "admissionId" uuid REFERENCES "admissions"("id"),
      "companyId" uuid REFERENCES "companies"("id"),
      "serviceId" uuid NOT NULL REFERENCES "price_list"("id"),
      "category" varchar NOT NULL,
      "description" varchar NOT NULL,
      "qty" int NOT NULL CHECK ("qty" > 0),
      "unitPrice" numeric(12,2) NOT NULL CHECK ("unitPrice" >= 0),
      "status" varchar NOT NULL DEFAULT 'unpaid' CHECK ("status" IN ('unpaid', 'paid', 'cancelled')),
      "labOrderId" uuid REFERENCES "lab_orders"("id"),
      "radOrderId" uuid REFERENCES "radiology_orders"("id"),
      "receiptId" uuid REFERENCES "receipts"("id"),
      "createdBy" varchar NOT NULL,
      "createdAt" timestamptz NOT NULL DEFAULT now(),
      "paidAt" timestamptz,
      CHECK (("kind" = 'outpatient' AND "visitId" IS NOT NULL AND "admissionId" IS NULL)
          OR ("kind" = 'inpatient' AND "admissionId" IS NOT NULL AND "visitId" IS NULL)))`);
    await q.query('CREATE INDEX IF NOT EXISTS "IDX_charges_visit" ON "patient_charges" ("visitId")');
    await q.query('CREATE INDEX IF NOT EXISTS "IDX_charges_admission" ON "patient_charges" ("admissionId")');
    await q.query('CREATE INDEX IF NOT EXISTS "IDX_charges_patient_status" ON "patient_charges" ("patientId", "status")');
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "patient_charges"');
    await q.query('DROP SEQUENCE IF EXISTS receipt_seq');
    await q.query('DROP TABLE "receipts"');
    await q.query('ALTER TABLE "radiology_orders" DROP COLUMN "serviceId", DROP COLUMN "released"');
    await q.query('ALTER TABLE "lab_orders" DROP COLUMN "released"');
    await q.query('ALTER TABLE "lab_tests" DROP COLUMN "serviceId"');
    await q.query('ALTER TABLE "visits" DROP COLUMN "companyId"');
  }
}

