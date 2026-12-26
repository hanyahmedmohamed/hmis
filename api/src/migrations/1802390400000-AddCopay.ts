import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCopay1802390400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "copay_rules" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "companyId" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
      "category" varchar, "serviceId" uuid REFERENCES "price_list"("id") ON DELETE CASCADE,
      "type" varchar CHECK ("type" IN ('pct', 'amount')), "value" numeric(12,2) CHECK ("value" >= 0),
      "maxCompany" numeric(12,2) CHECK ("maxCompany" >= 0))`);
    await q.query(`CREATE UNIQUE INDEX "copay_rules_key" ON "copay_rules" ("companyId", COALESCE("category", ''), COALESCE("serviceId"::text, ''))`);
    await q.query('ALTER TABLE "patient_charges" ADD COLUMN "copayType" varchar, ADD COLUMN "copayValue" numeric(12,2), ADD COLUMN "copayBy" varchar');
    await q.query('ALTER TABLE "invoices" ADD COLUMN "encounterId" uuid, ADD COLUMN "companyByCategory" jsonb');
    await q.query('ALTER TABLE "invoice_items" ADD COLUMN "companyShare" numeric(12,2)');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "invoice_items" DROP COLUMN "companyShare"');
    await q.query('ALTER TABLE "invoices" DROP COLUMN "encounterId", DROP COLUMN "companyByCategory"');
    await q.query('ALTER TABLE "patient_charges" DROP COLUMN "copayType", DROP COLUMN "copayValue", DROP COLUMN "copayBy"');
    await q.query('DROP TABLE "copay_rules"');
  }
}
