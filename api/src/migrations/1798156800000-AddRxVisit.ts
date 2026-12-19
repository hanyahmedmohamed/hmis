import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRxVisit1798156800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "prescriptions" ADD COLUMN IF NOT EXISTS "visitId" uuid REFERENCES "visits"("id")');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "prescriptions" DROP COLUMN IF EXISTS "visitId"');
  }
}
