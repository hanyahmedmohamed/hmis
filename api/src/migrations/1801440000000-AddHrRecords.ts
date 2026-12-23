import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddHrRecords1801440000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "hr_records" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "type" varchar NOT NULL,
      "employeeId" uuid REFERENCES "employees"("id"),
      "title" varchar NOT NULL DEFAULT '',
      "fromDate" date,
      "toDate" date,
      "amount" numeric(12,2),
      "status" varchar NOT NULL DEFAULT 'pending',
      "createdBy" varchar NOT NULL,
      "decidedBy" varchar,
      "createdAt" timestamptz NOT NULL DEFAULT now())`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE "hr_records"`);
  }
}
