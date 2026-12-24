import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAdmissionInvoice1801872000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('ALTER TABLE "admissions" ADD COLUMN IF NOT EXISTS "invoiceId" uuid');
  }
  async down(q: QueryRunner) {
    await q.query('ALTER TABLE "admissions" DROP COLUMN IF EXISTS "invoiceId"');
  }
}
