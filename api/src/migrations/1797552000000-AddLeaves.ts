import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLeaves1797552000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE IF NOT EXISTS "leaves" ("employeeId" uuid NOT NULL REFERENCES "employees"("id") ON DELETE CASCADE, "date" date NOT NULL, PRIMARY KEY ("employeeId", "date"))');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE IF EXISTS "leaves"');
  }
}
