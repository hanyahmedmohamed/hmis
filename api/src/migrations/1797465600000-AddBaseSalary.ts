import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBaseSalary1797465600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "baseSalary" integer NOT NULL DEFAULT 0');
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "employees" DROP COLUMN IF EXISTS "baseSalary"');
  }
}
