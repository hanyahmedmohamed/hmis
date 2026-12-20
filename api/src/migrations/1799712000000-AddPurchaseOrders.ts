import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPurchaseOrders1799712000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "pricing_tiers" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "fromCost" numeric(14,2) NOT NULL,
      "toCost" numeric(14,2),
      "pct" numeric(8,2) NOT NULL,
      "kind" varchar NOT NULL DEFAULT 'markup')`);
    await q.query(`CREATE TABLE "purchase_orders" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "requestId" uuid NOT NULL REFERENCES "purchase_requests"("id"),
      "supplierId" uuid NOT NULL REFERENCES "inv_suppliers"("id"),
      "storeId" uuid NOT NULL REFERENCES "stores"("id"),
      "status" varchar NOT NULL DEFAULT 'sent',
      "createdBy" varchar NOT NULL,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query(`CREATE TABLE "purchase_order_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "orderId" uuid NOT NULL REFERENCES "purchase_orders"("id") ON DELETE CASCADE,
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id"),
      "qty" int NOT NULL CHECK ("qty" > 0),
      "unitPrice" numeric(14,2) NOT NULL,
      "receivedQty" int NOT NULL DEFAULT 0 CHECK ("receivedQty" >= 0 AND "receivedQty" <= "qty"))`);
    await q.query(`CREATE TABLE "goods_receipts" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "orderId" uuid NOT NULL REFERENCES "purchase_orders"("id"),
      "invoiceNo" varchar NOT NULL,
      "invoiceDate" date NOT NULL,
      "status" varchar NOT NULL DEFAULT 'pending',
      "receivedBy" varchar NOT NULL,
      "decidedBy" varchar,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query(`CREATE TABLE "goods_receipt_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "receiptId" uuid NOT NULL REFERENCES "goods_receipts"("id") ON DELETE CASCADE,
      "orderLineId" uuid NOT NULL REFERENCES "purchase_order_lines"("id"),
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id"),
      "qty" int NOT NULL CHECK ("qty" > 0),
      "unitCost" numeric(14,2) NOT NULL,
      "batchNumber" varchar NOT NULL DEFAULT '',
      "expiryDate" date)`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "goods_receipt_lines", "goods_receipts", "purchase_order_lines", "purchase_orders", "pricing_tiers"');
  }
}