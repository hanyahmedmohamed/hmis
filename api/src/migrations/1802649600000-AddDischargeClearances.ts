import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDischargeClearances1802649600000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`ALTER TABLE "admissions" ADD COLUMN "dischargeOrder" jsonb, ADD COLUMN "clearances" jsonb`);
  }

  async down(q: QueryRunner) {
    await q.query('ALTER TABLE "admissions" DROP COLUMN "dischargeOrder", DROP COLUMN "clearances"');
  }
}
