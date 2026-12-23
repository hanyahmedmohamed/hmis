import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddItemDetails1801612800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "inv_items" ADD COLUMN IF NOT EXISTS "nameEn" varchar, ADD COLUMN IF NOT EXISTS "barcode" varchar, ADD COLUMN IF NOT EXISTS "financialCategory" varchar, ADD COLUMN IF NOT EXISTS "pricingCategory" varchar, ADD COLUMN IF NOT EXISTS "excluded" boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS "hasExpiry" boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS "isStock" boolean NOT NULL DEFAULT true, ADD COLUMN IF NOT EXISTS "description" text, ADD COLUMN IF NOT EXISTS "isPrescription" boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS "manufacturer" varchar, ADD COLUMN IF NOT EXISTS "supplierId" uuid REFERENCES "inv_suppliers"("id"), ADD COLUMN IF NOT EXISTS "bigUnit" varchar, ADD COLUMN IF NOT EXISTS "conversionFactor" int NOT NULL DEFAULT 1 CHECK ("conversionFactor" > 0), ADD COLUMN IF NOT EXISTS "itemType" varchar, ADD COLUMN IF NOT EXISTS "printBarcode" boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS "barcodeCopies" int NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS "notes" text, ADD COLUMN IF NOT EXISTS "sideEffects" text`);
    await q.query(`UPDATE "inv_items" SET "itemType" = 'drug' WHERE "drugId" IS NOT NULL`);
    await q.query(`CREATE UNIQUE INDEX "inv_items_barcode_uq" ON "inv_items" ("barcode") WHERE "barcode" IS NOT NULL`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP INDEX "inv_items_barcode_uq"');
    await q.query(`ALTER TABLE "inv_items" DROP COLUMN "nameEn", DROP COLUMN "barcode", DROP COLUMN "financialCategory", DROP COLUMN "pricingCategory", DROP COLUMN "excluded", DROP COLUMN "hasExpiry", DROP COLUMN "isStock", DROP COLUMN "description", DROP COLUMN "isPrescription", DROP COLUMN "manufacturer", DROP COLUMN "supplierId", DROP COLUMN "bigUnit", DROP COLUMN "conversionFactor", DROP COLUMN "itemType", DROP COLUMN "printBarcode", DROP COLUMN "barcodeCopies", DROP COLUMN "notes", DROP COLUMN "sideEffects"`);
  }
}
