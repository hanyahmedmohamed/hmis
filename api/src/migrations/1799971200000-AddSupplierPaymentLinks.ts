import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSupplierPaymentLinks1799971200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "inv_payments" ADD COLUMN IF NOT EXISTS "receiptId" uuid REFERENCES "goods_receipts"("id")');
    await q.query('ALTER TABLE "inv_payments" ADD COLUMN IF NOT EXISTS "note" varchar');
    await q.query('ALTER TABLE "inv_payments" ADD COLUMN IF NOT EXISTS "createdAt" timestamptz NOT NULL DEFAULT now()');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "inv_payments" DROP COLUMN "receiptId", DROP COLUMN "note"');
  }
}