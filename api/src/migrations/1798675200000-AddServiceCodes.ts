import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddServiceCodes1798675200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "price_list" ADD COLUMN IF NOT EXISTS "code" varchar');
    await q.query(`WITH n AS (SELECT "id", row_number() OVER (ORDER BY "name") AS r FROM "price_list" WHERE "code" IS NULL) UPDATE "price_list" p SET "code" = 'SV-' || n.r FROM n WHERE p."id" = n."id"`);
    await q.query('CREATE UNIQUE INDEX IF NOT EXISTS "price_list_code_uq" ON "price_list" (upper("code"))');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP INDEX IF EXISTS "price_list_code_uq"');
    await q.query('ALTER TABLE "price_list" DROP COLUMN IF EXISTS "code"');
  }
}
