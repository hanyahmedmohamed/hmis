import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPurchaseRequests1799625600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE "purchase_approval_steps" ("level" int NOT NULL, "userId" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE, PRIMARY KEY ("level", "userId"))');
    await q.query(`CREATE TABLE "purchase_requests" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "storeId" uuid NOT NULL REFERENCES "stores"("id"),
      "note" varchar,
      "status" varchar NOT NULL DEFAULT 'pending',
      "currentLevel" int NOT NULL DEFAULT 1,
      "requestedBy" varchar NOT NULL,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query(`CREATE TABLE "purchase_request_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "requestId" uuid NOT NULL REFERENCES "purchase_requests"("id") ON DELETE CASCADE,
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id"),
      "qty" int NOT NULL CHECK ("qty" > 0))`);
    await q.query(`CREATE TABLE "purchase_request_actions" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "requestId" uuid NOT NULL REFERENCES "purchase_requests"("id") ON DELETE CASCADE,
      "level" int NOT NULL,
      "action" varchar NOT NULL,
      "byUser" varchar NOT NULL,
      "note" varchar,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "purchase_request_actions", "purchase_request_lines", "purchase_requests", "purchase_approval_steps"');
  }
}