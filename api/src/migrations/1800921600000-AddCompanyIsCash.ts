import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCompanyIsCash1800921600000 implements MigrationInterface {
  name = 'AddCompanyIsCash1800921600000';

  async up(q: QueryRunner): Promise<void> {
    // كل مريض ليه شركة؛ الكاش بقى شركة اسمها "كاش" على القايمة الأساسية، ودي اللي بتتحاسب بإيصال
    await q.query('ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "isCash" boolean NOT NULL DEFAULT false');
    await q.query(`INSERT INTO "companies" ("name", "listId") SELECT 'كاش', "id" FROM "price_lists" WHERE "isDefault" ON CONFLICT ("name") DO NOTHING`);
    await q.query(`UPDATE "companies" SET "isCash" = true WHERE "name" = 'كاش'`);
    // الأعمدة دي بتاعتنا: الفاضي فيها كان معناه كاش
    await q.query(`UPDATE "visits" SET "companyId" = (SELECT "id" FROM "companies" WHERE "isCash" LIMIT 1) WHERE "companyId" IS NULL`);
    await q.query(`UPDATE "patient_charges" SET "companyId" = (SELECT "id" FROM "companies" WHERE "isCash" LIMIT 1) WHERE "companyId" IS NULL`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "companies" DROP COLUMN "isCash"');
  }
}
