import { MigrationInterface, QueryRunner } from 'typeorm';

// تحمّل المريض لكل خدمة على مستوى قايمة الأسعار
export class AddListCopay1803427200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "list_copay" (
      "listId" uuid NOT NULL REFERENCES "price_lists"("id") ON DELETE CASCADE,
      "serviceId" uuid NOT NULL REFERENCES "price_list"("id") ON DELETE CASCADE,
      "type" varchar NOT NULL CHECK ("type" IN ('pct', 'amount')),
      "value" numeric(12,2) NOT NULL CHECK ("value" >= 0),
      PRIMARY KEY ("listId", "serviceId"))`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "list_copay"');
  }
}
