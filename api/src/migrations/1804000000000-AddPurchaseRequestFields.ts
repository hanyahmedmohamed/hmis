import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPurchaseRequestFields1804000000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "purchase_requests" ADD COLUMN IF NOT EXISTS "requestDate" date, ADD COLUMN IF NOT EXISTS "department" varchar, ADD COLUMN IF NOT EXISTS "requestedByName" varchar, ADD COLUMN IF NOT EXISTS "description" varchar');
    await q.query('ALTER TABLE "purchase_request_lines" ADD COLUMN IF NOT EXISTS "unit" varchar, ADD COLUMN IF NOT EXISTS "unitQty" int, ADD COLUMN IF NOT EXISTS "note" varchar');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "purchase_requests" DROP COLUMN "requestDate", DROP COLUMN "department", DROP COLUMN "requestedByName", DROP COLUMN "description"');
    await q.query('ALTER TABLE "purchase_request_lines" DROP COLUMN "unit", DROP COLUMN "unitQty", DROP COLUMN "note"');
  }
}
