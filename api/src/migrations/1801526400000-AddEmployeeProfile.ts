import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEmployeeProfile1801526400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "employees" ADD "profile" jsonb NOT NULL DEFAULT '{}'`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "employees" DROP COLUMN "profile"`);
  }
}
