import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInvoiceLineShares1802476800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "invoices" ADD COLUMN "companyByLine" jsonb');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "invoices" DROP COLUMN "companyByLine"');
  }
}
