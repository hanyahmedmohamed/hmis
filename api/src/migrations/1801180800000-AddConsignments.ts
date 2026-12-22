import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddConsignments1801180800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE "consignment_lines" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "supplierId" uuid NOT NULL REFERENCES "inv_suppliers"("id"), "storeId" uuid NOT NULL REFERENCES "stores"("id"), "itemId" uuid NOT NULL REFERENCES "inv_items"("id"), "batchNumber" varchar NOT NULL, "expiryDate" date, "qty" int NOT NULL CHECK ("qty" > 0), "returnedQty" int NOT NULL DEFAULT 0, "unitCost" numeric(14,4) NOT NULL, "docNo" varchar NOT NULL, "byUser" varchar NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now())');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "consignment_lines"');
  }
}
