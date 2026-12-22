import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPatientReturns1801094400000 implements MigrationInterface {
  name = 'AddPatientReturns1801094400000';
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "patient_order_lines" ADD COLUMN IF NOT EXISTS "returnedQty" int NOT NULL DEFAULT 0');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "patient_order_lines" DROP COLUMN "returnedQty"');
  }
}
