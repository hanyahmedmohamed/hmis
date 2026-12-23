import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSupplierDetails1801785600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "inv_suppliers" ADD COLUMN IF NOT EXISTS "nameEn" varchar, ADD COLUMN IF NOT EXISTS "description" varchar, ADD COLUMN IF NOT EXISTS "commercialReg" varchar, ADD COLUMN IF NOT EXISTS "taxReg" varchar, ADD COLUMN IF NOT EXISTS "address" varchar, ADD COLUMN IF NOT EXISTS "fax" varchar, ADD COLUMN IF NOT EXISTS "website" varchar, ADD COLUMN IF NOT EXISTS "contactName" varchar, ADD COLUMN IF NOT EXISTS "contactPhone" varchar, ADD COLUMN IF NOT EXISTS "contactEmail" varchar, ADD COLUMN IF NOT EXISTS "notes" varchar, ADD COLUMN IF NOT EXISTS "isActive" boolean NOT NULL DEFAULT true`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "inv_suppliers" DROP COLUMN "nameEn", DROP COLUMN "description", DROP COLUMN "commercialReg", DROP COLUMN "taxReg", DROP COLUMN "address", DROP COLUMN "fax", DROP COLUMN "website", DROP COLUMN "contactName", DROP COLUMN "contactPhone", DROP COLUMN "contactEmail", DROP COLUMN "notes", DROP COLUMN "isActive"`);
  }
}
