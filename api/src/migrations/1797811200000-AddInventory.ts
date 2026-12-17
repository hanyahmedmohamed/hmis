import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInventory1797811200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE "inv_items" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL UNIQUE, "unit" varchar NOT NULL, "minQty" int NOT NULL DEFAULT 0, "qty" int NOT NULL DEFAULT 0 CHECK ("qty" >= 0))');
    await q.query('CREATE TABLE "inv_suppliers" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL UNIQUE, "phone" varchar)');
    await q.query('CREATE TABLE "inv_moves" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "itemId" uuid NOT NULL REFERENCES "inv_items"("id"), "type" varchar NOT NULL, "qty" int NOT NULL, "unitCost" numeric(12,2), "supplierId" uuid REFERENCES "inv_suppliers"("id"), "department" varchar, "byUser" varchar NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now())');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "inv_moves", "inv_suppliers", "inv_items"');
  }
}
