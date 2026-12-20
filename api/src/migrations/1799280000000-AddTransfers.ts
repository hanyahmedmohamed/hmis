import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTransfers1799280000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "store_transfers" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "fromStoreId" uuid NOT NULL REFERENCES "stores"("id"),
      "toStoreId" uuid NOT NULL REFERENCES "stores"("id"),
      "status" varchar NOT NULL DEFAULT 'sent',
      "createdBy" varchar NOT NULL,
      "receivedBy" varchar,
      "createdAt" timestamptz NOT NULL DEFAULT now(),
      "receivedAt" timestamptz,
      CHECK ("fromStoreId" <> "toStoreId"))`);
    await q.query(`CREATE TABLE "store_transfer_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "transferId" uuid NOT NULL REFERENCES "store_transfers"("id") ON DELETE CASCADE,
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id"),
      "batchNumber" varchar NOT NULL DEFAULT '',
      "expiryDate" date,
      "qty" int NOT NULL CHECK ("qty" > 0))`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "store_transfer_lines", "store_transfers"');
  }
}