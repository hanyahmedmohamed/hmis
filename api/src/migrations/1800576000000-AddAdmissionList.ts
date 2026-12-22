import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAdmissionList1800576000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "admissions" ADD COLUMN "listId" uuid REFERENCES "price_lists"("id")');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "admissions" DROP COLUMN "listId"');
  }
}
