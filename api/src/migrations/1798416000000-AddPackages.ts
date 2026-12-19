import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPackages1798416000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE IF NOT EXISTS "package_items" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "packageId" uuid NOT NULL REFERENCES "price_list"("id") ON DELETE CASCADE, "category" varchar NOT NULL, "description" varchar NOT NULL, "qty" int NOT NULL DEFAULT 1 CHECK ("qty" > 0))');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE IF EXISTS "package_items"');
  }
}
