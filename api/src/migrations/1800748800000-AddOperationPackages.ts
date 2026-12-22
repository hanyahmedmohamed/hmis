import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOperationPackages1800748800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE "operation_packages" ("serviceId" uuid PRIMARY KEY REFERENCES "price_list"("id"), "stayDays" int NOT NULL CHECK ("stayDays" >= 0), "suppliesLimit" numeric(12,2) NOT NULL, "drugsLimit" numeric(12,2) NOT NULL)');
    await q.query('ALTER TABLE "admissions" ADD COLUMN "operation" jsonb');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "admissions" DROP COLUMN "operation"');
    await q.query('DROP TABLE "operation_packages"');
  }
}
