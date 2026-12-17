import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddExpenses1798070400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE "expenses" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "date" date NOT NULL, "category" varchar NOT NULL, "amount" numeric(12,2) NOT NULL CHECK ("amount" > 0), "note" varchar, "byUser" varchar NOT NULL)');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "expenses"');
  }
}
