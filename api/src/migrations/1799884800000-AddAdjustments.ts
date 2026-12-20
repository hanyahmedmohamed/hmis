import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAdjustments1799884800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "stock_adjustments" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "storeId" uuid NOT NULL REFERENCES "stores"("id"),
      "kind" varchar NOT NULL,
      "reason" varchar NOT NULL,
      "status" varchar NOT NULL DEFAULT 'pending',
      "createdBy" varchar NOT NULL,
      "decidedBy" varchar,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query(`CREATE TABLE "stock_adjustment_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "adjustmentId" uuid NOT NULL REFERENCES "stock_adjustments"("id") ON DELETE CASCADE,
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id"),
      "qty" int NOT NULL CHECK ("qty" > 0),
      "batchNumber" varchar NOT NULL DEFAULT '',
      "expiryDate" date)`);
    await q.query(`CREATE TABLE "stocktakes" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "storeId" uuid NOT NULL REFERENCES "stores"("id"),
      "status" varchar NOT NULL DEFAULT 'open',
      "createdBy" varchar NOT NULL,
      "decidedBy" varchar,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query(`CREATE TABLE "stocktake_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "stocktakeId" uuid NOT NULL REFERENCES "stocktakes"("id") ON DELETE CASCADE,
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id"),
      "batchNumber" varchar NOT NULL DEFAULT '',
      "expiryDate" date,
      "systemQty" int NOT NULL,
      "countedQty" int CHECK ("countedQty" >= 0))`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "stocktake_lines", "stocktakes", "stock_adjustment_lines", "stock_adjustments"');
  }
}