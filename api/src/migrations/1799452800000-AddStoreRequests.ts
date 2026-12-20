import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddStoreRequests1799452800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "issue_requests" ADD COLUMN "toStoreId" uuid REFERENCES "stores"("id"), ALTER COLUMN "departmentId" DROP NOT NULL');
    await q.query('ALTER TABLE "issue_requests" ADD CHECK (("departmentId" IS NOT NULL) <> ("toStoreId" IS NOT NULL))');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "issue_requests" DROP COLUMN "toStoreId"');
  }
}