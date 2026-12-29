import { MigrationInterface, QueryRunner } from 'typeorm';

// رقم تشغيلة تلقائي لكل إضافة رصيد
export class AddStockBatchSeq1803600000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE SEQUENCE IF NOT EXISTS "stock_batch_seq" START 1');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP SEQUENCE IF EXISTS "stock_batch_seq"');
  }
}
