import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddIssues1799366400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "issue_requests" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "departmentId" uuid NOT NULL REFERENCES "departments"("id"),
      "storeId" uuid NOT NULL REFERENCES "stores"("id"),
      "status" varchar NOT NULL DEFAULT 'pending',
      "direct" boolean NOT NULL DEFAULT false,
      "requestedBy" varchar NOT NULL,
      "decidedBy" varchar,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query(`CREATE TABLE "issue_request_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "requestId" uuid NOT NULL REFERENCES "issue_requests"("id") ON DELETE CASCADE,
      "itemId" uuid NOT NULL REFERENCES "inv_items"("id"),
      "qty" int NOT NULL CHECK ("qty" > 0),
      "issuedQty" int NOT NULL DEFAULT 0 CHECK ("issuedQty" <= "qty"))`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "issue_request_lines", "issue_requests"');
  }
}