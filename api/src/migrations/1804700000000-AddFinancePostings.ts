import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFinancePostings1804700000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('CREATE TABLE IF NOT EXISTS "finance_postings" ("key" varchar PRIMARY KEY, "journalId" uuid REFERENCES "finance_records"("id"), "createdAt" timestamptz NOT NULL DEFAULT now())');
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE IF EXISTS "finance_postings"');
  }
}
