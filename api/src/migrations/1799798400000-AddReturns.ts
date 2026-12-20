import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddReturns1799798400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "stock_returns" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "kind" varchar NOT NULL,
      "storeId" uuid NOT NULL REFERENCES "stores"("id"),
      "toStoreId" uuid REFERENCES "stores"("id"),
      "departmentId" uuid REFERENCES "departments"("id"),
      "supplierId" uuid REFERENCES "inv_suppliers"("id"),
      "reason" varchar NOT NULL,
      "status" varchar NOT NULL DEFAULT 'done',
      "createdBy" varchar NOT NULL,
      "decidedBy" varchar,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query(`CREATE TABLE "stock_return_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "returnId" uuid NOT NULL REFERENCES "stock_returns"("id") ON DELETE CASCADE,
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id"),
      "batchNumber" varchar NOT NULL DEFAULT '',
      "expiryDate" date,
      "qty" int NOT NULL CHECK ("qty" > 0))`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "stock_return_lines", "stock_returns"');
  }
}