import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRefLists1802995200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "ref_lists" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "kind" varchar NOT NULL, "name" varchar NOT NULL, "nameEn" varchar, "code" varchar, "isActive" boolean NOT NULL DEFAULT true, UNIQUE ("kind", "name"))`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "ref_lists"');
  }
}
