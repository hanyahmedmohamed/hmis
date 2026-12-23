import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddGoodsVoucher1801699200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "goods_receipts" ADD COLUMN IF NOT EXISTS "txNo" bigserial, ADD COLUMN IF NOT EXISTS "txDate" date, ADD COLUMN IF NOT EXISTS "invoiceValue" numeric(14,2), ADD COLUMN IF NOT EXISTS "tax" numeric(14,2), ADD COLUMN IF NOT EXISTS "vat" numeric(14,2), ADD COLUMN IF NOT EXISTS "withholdingTax" numeric(14,2), ADD COLUMN IF NOT EXISTS "additionalAmount" numeric(14,2), ADD COLUMN IF NOT EXISTS "delegate" varchar, ADD COLUMN IF NOT EXISTS "receiver" varchar, ADD COLUMN IF NOT EXISTS "description" text, ADD COLUMN IF NOT EXISTS "notes" text, ADD COLUMN IF NOT EXISTS "attachment" bytea, ADD COLUMN IF NOT EXISTS "attachmentName" varchar, ADD COLUMN IF NOT EXISTS "attachmentType" varchar`);
    await q.query(`ALTER TABLE "goods_receipt_lines" ADD COLUMN IF NOT EXISTS "costType" varchar, ADD COLUMN IF NOT EXISTS "taxType" varchar, ADD COLUMN IF NOT EXISTS "tax" numeric(14,2), ADD COLUMN IF NOT EXISTS "salePrice" numeric(14,4), ADD COLUMN IF NOT EXISTS "barcodeCount" int, ADD COLUMN IF NOT EXISTS "notes" text, ALTER COLUMN "unitCost" TYPE numeric(14,4)`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "goods_receipts" DROP COLUMN "txNo", DROP COLUMN "txDate", DROP COLUMN "invoiceValue", DROP COLUMN "tax", DROP COLUMN "vat", DROP COLUMN "withholdingTax", DROP COLUMN "additionalAmount", DROP COLUMN "delegate", DROP COLUMN "receiver", DROP COLUMN "description", DROP COLUMN "notes", DROP COLUMN "attachment", DROP COLUMN "attachmentName", DROP COLUMN "attachmentType"`);
    await q.query(`ALTER TABLE "goods_receipt_lines" DROP COLUMN "costType", DROP COLUMN "taxType", DROP COLUMN "tax", DROP COLUMN "salePrice", DROP COLUMN "barcodeCount", DROP COLUMN "notes"`);
  }
}
