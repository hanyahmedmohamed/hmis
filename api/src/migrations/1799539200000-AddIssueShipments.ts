import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddIssueShipments1799539200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "issue_shipments" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "requestId" uuid NOT NULL REFERENCES "issue_requests"("id") ON DELETE CASCADE,
      "status" varchar NOT NULL DEFAULT 'sent',
      "sentBy" varchar NOT NULL,
      "decidedBy" varchar,
      "createdAt" timestamptz NOT NULL DEFAULT now(),
      "decidedAt" timestamptz)`);
    await q.query(`CREATE TABLE "issue_shipment_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "shipmentId" uuid NOT NULL REFERENCES "issue_shipments"("id") ON DELETE CASCADE,
      "lineId" uuid NOT NULL REFERENCES "issue_request_lines"("id") ON DELETE CASCADE,
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id"),
      "batchNumber" varchar NOT NULL DEFAULT '',
      "expiryDate" date,
      "qty" int NOT NULL CHECK ("qty" > 0))`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "issue_shipment_lines", "issue_shipments"');
  }
}