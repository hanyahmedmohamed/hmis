import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPrices1798329600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE IF NOT EXISTS "price_list" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL UNIQUE, "category" varchar NOT NULL, "price" numeric(12,2) NOT NULL CHECK ("price" >= 0))');
    await q.query('ALTER TABLE "drugs" ADD COLUMN IF NOT EXISTS "salePrice" numeric(12,2) NOT NULL DEFAULT 0');
    await q.query('ALTER TABLE "inv_items" ADD COLUMN IF NOT EXISTS "salePrice" numeric(12,2) NOT NULL DEFAULT 0');
    await q.query('ALTER TABLE "inv_orders" ADD COLUMN IF NOT EXISTS "drugId" uuid REFERENCES "drugs"("id")');
    await q.query('ALTER TABLE "inv_orders" ALTER COLUMN "itemId" DROP NOT NULL');
    await q.query('ALTER TABLE "inv_orders" DROP CONSTRAINT IF EXISTS "inv_orders_one_target"');
    await q.query('ALTER TABLE "inv_orders" ADD CONSTRAINT "inv_orders_one_target" CHECK (("itemId" IS NULL) <> ("drugId" IS NULL))');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "inv_orders" DROP CONSTRAINT IF EXISTS "inv_orders_one_target"');
    await q.query('ALTER TABLE "inv_orders" DROP COLUMN IF EXISTS "drugId"');
    await q.query('ALTER TABLE "inv_items" DROP COLUMN IF EXISTS "salePrice"');
    await q.query('ALTER TABLE "drugs" DROP COLUMN IF EXISTS "salePrice"');
    await q.query('DROP TABLE IF EXISTS "price_list"');
  }
}
