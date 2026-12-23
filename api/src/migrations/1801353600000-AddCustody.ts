import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCustody1801353600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "custody_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "doctorId" uuid NOT NULL REFERENCES "doctors"("id"),
      "storeId" uuid NOT NULL REFERENCES "stores"("id"),
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id"),
      "batchNumber" varchar NOT NULL,
      "expiryDate" date,
      "qty" int NOT NULL CHECK ("qty" > 0),
      "consumedQty" int NOT NULL DEFAULT 0 CHECK ("consumedQty" >= 0),
      "returnedQty" int NOT NULL DEFAULT 0 CHECK ("returnedQty" >= 0),
      "pendingQty" int NOT NULL DEFAULT 0 CHECK ("pendingQty" >= 0),
      "note" varchar,
      "createdBy" varchar NOT NULL,
      "createdAt" timestamptz NOT NULL DEFAULT now(),
      CHECK ("consumedQty" + "returnedQty" + "pendingQty" <= "qty"))`);
    await q.query(`CREATE TABLE "custody_settlements" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "lineId" uuid NOT NULL REFERENCES "custody_lines"("id"),
      "type" varchar NOT NULL CHECK ("type" IN ('consume', 'return')),
      "qty" int NOT NULL CHECK ("qty" > 0),
      "status" varchar NOT NULL CHECK ("status" IN ('pending', 'done', 'rejected', 'cancelled')),
      "patientId" uuid REFERENCES "patients"("id"),
      "admissionId" uuid REFERENCES "admissions"("id"),
      "visitId" uuid REFERENCES "visits"("id"),
      "invoiceId" uuid,
      "byUser" varchar NOT NULL,
      "decidedBy" varchar,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "custody_settlements", "custody_lines"');
  }
}
