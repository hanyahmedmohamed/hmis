import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPatientOrders1800144000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "patient_orders" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "kind" varchar NOT NULL CHECK ("kind" IN ('outpatient', 'inpatient')),
      "patientId" uuid NOT NULL REFERENCES "patients"("id"),
      "visitId" uuid REFERENCES "visits"("id"),
      "admissionId" uuid REFERENCES "admissions"("id"),
      "status" varchar NOT NULL DEFAULT 'pending',
      "note" varchar,
      "createdBy" varchar NOT NULL,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query(`CREATE TABLE "patient_order_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "orderId" uuid NOT NULL REFERENCES "patient_orders"("id") ON DELETE CASCADE,
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id"),
      "qty" int NOT NULL CHECK ("qty" > 0),
      "dispensedQty" int NOT NULL DEFAULT 0 CHECK ("dispensedQty" <= "qty"),
      "instructions" varchar)`);
    await q.query(`CREATE TABLE "patient_dispenses" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "orderId" uuid NOT NULL REFERENCES "patient_orders"("id") ON DELETE CASCADE,
      "storeId" uuid NOT NULL REFERENCES "stores"("id"),
      "byUser" varchar NOT NULL,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "patient_dispenses", "patient_order_lines", "patient_orders"');
  }
}