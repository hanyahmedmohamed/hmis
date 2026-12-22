import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRequestApproval1801267200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "issue_requests" ADD COLUMN "approvedBy" varchar');
    // الطلبات اللي اتصرف منها قبل التعديل تعتبر معتمدة
    await q.query(`UPDATE "issue_requests" SET "approvedBy" = 'system' WHERE "status" IN ('partial', 'issued')`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "issue_requests" DROP COLUMN "approvedBy"');
  }
}
