import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPurchases1797897600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "inv_orders" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "supplierId" uuid NOT NULL REFERENCES "inv_suppliers"("id"), "itemId" uuid NOT NULL REFERENCES "inv_items"("id"), "qty" int NOT NULL, "unitCost" numeric(12,2) NOT NULL, "status" varchar NOT NULL DEFAULT 'pending', "createdBy" varchar NOT NULL, "approvedBy" varchar, "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query('CREATE TABLE "inv_payments" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "supplierId" uuid NOT NULL REFERENCES "inv_suppliers"("id"), "amount" numeric(12,2) NOT NULL, "byUser" varchar NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now())');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "inv_payments", "inv_orders"');
  }
}
