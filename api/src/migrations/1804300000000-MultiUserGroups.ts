import { MigrationInterface, QueryRunner } from 'typeorm';

// المستخدم يبقى في أكتر من مجموعة
export class MultiUserGroups1804300000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "user_group_members" (
      "userId" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "groupId" uuid NOT NULL REFERENCES "user_groups"("id") ON DELETE CASCADE,
      PRIMARY KEY ("userId", "groupId"))`);
    await q.query(`INSERT INTO "user_group_members" SELECT "id", "groupId" FROM "users" WHERE "groupId" IS NOT NULL`);
    await q.query(`ALTER TABLE "users" DROP COLUMN "groupId"`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "users" ADD "groupId" uuid REFERENCES "user_groups"("id")`);
    await q.query(`UPDATE "users" u SET "groupId" = (SELECT m."groupId" FROM "user_group_members" m WHERE m."userId" = u."id" LIMIT 1)`);
    await q.query(`DROP TABLE "user_group_members"`);
  }
}
