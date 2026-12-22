import { MigrationInterface, QueryRunner } from 'typeorm';

// بنعلّم على اللي نزل في فاتورة عشان ميتحسبش مرتين
export class AddChargeInvoicing1801008000000 implements MigrationInterface {
  name = 'AddChargeInvoicing1801008000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "patient_charges" ADD COLUMN IF NOT EXISTS "invoiceId" uuid REFERENCES "invoices"("id")');
    await q.query('ALTER TABLE "patient_order_lines" ADD COLUMN IF NOT EXISTS "invoicedQty" int NOT NULL DEFAULT 0');
    await q.query('ALTER TABLE "prescriptions" ADD COLUMN IF NOT EXISTS "invoiceId" uuid REFERENCES "invoices"("id")');
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "prescriptions" DROP COLUMN "invoiceId"');
    await q.query('ALTER TABLE "patient_order_lines" DROP COLUMN "invoicedQty"');
    await q.query('ALTER TABLE "patient_charges" DROP COLUMN "invoiceId"');
  }
}
