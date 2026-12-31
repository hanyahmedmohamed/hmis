import { MigrationInterface, QueryRunner } from 'typeorm';

// الإضافة المباشرة ملهاش طلب شراء
export class DirectReceipt1805100000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "purchase_orders" ALTER COLUMN "requestId" DROP NOT NULL');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "purchase_orders" ALTER COLUMN "requestId" SET NOT NULL');
  }
}
