import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFinance1801958400000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE IF NOT EXISTS "finance_records" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "type" varchar NOT NULL, "date" date NOT NULL, "dueDate" date,
      "title" varchar NOT NULL, "party" varchar, "ref" varchar, "amount" numeric(14,2), "rate" numeric(7,2), "lines" jsonb,
      "status" varchar NOT NULL DEFAULT 'pending', "createdBy" varchar NOT NULL, "decidedBy" varchar,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
    await q.query('CREATE TABLE IF NOT EXISTS "finance_closed_periods" ("month" varchar(7) PRIMARY KEY, "closedBy" varchar NOT NULL)');
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE IF EXISTS "finance_records", "finance_closed_periods"');
  }
}
