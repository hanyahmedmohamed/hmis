import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddFinanceSetup1802822400000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE "finance_setup" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "kind" varchar NOT NULL, "code" varchar NOT NULL, "name" varchar NOT NULL,
      "type" varchar, "rate" numeric(5,2), "accountId" uuid REFERENCES "finance_setup"("id"), "serviceId" uuid REFERENCES "price_list"("id") ON DELETE CASCADE)`);
    await q.query('CREATE UNIQUE INDEX "finance_setup_code_uq" ON "finance_setup" ("kind", "code") WHERE "serviceId" IS NULL');
    await q.query('CREATE UNIQUE INDEX "finance_setup_service_uq" ON "finance_setup" ("serviceId")');
  }

  async down(q: QueryRunner) {
    await q.query('DROP TABLE "finance_setup"');
  }
}
