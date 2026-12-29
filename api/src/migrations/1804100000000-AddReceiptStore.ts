import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddReceiptStore1804100000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "goods_receipts" ADD COLUMN IF NOT EXISTS "storeId" uuid REFERENCES "stores"("id")');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "goods_receipts" DROP COLUMN "storeId"');
  }
}
