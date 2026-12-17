import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInsurance1797638400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE IF NOT EXISTS "insurers" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL UNIQUE, "coverage" int NOT NULL CHECK ("coverage" BETWEEN 0 AND 100))');
    await q.query('ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "insurerId" uuid REFERENCES "insurers"("id")');
    await q.query('ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "insurerName" varchar');
    await q.query('ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "insurerShare" numeric(12,2) NOT NULL DEFAULT 0');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "invoices" DROP COLUMN "insurerShare", DROP COLUMN "insurerName"');
    await q.query('ALTER TABLE "patients" DROP COLUMN "insurerId"');
    await q.query('DROP TABLE "insurers"');
  }
}
