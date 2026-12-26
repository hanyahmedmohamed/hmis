import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCancelAndRefunds1802563200000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('ALTER TABLE "patient_charges" ADD COLUMN "cancelReason" varchar, ADD COLUMN "cancelledBy" varchar, ADD COLUMN "cancelledAt" timestamptz, ADD COLUMN "refundReceiptId" uuid');
    await q.query('ALTER TABLE "admissions" ADD COLUMN "cancelReason" varchar, ADD COLUMN "cancelledBy" varchar, ADD COLUMN "cancelledAt" timestamptz');
  }

  async down(q: QueryRunner) {
    await q.query('ALTER TABLE "patient_charges" DROP COLUMN "cancelReason", DROP COLUMN "cancelledBy", DROP COLUMN "cancelledAt", DROP COLUMN "refundReceiptId"');
    await q.query('ALTER TABLE "admissions" DROP COLUMN "cancelReason", DROP COLUMN "cancelledBy", DROP COLUMN "cancelledAt"');
  }
}
