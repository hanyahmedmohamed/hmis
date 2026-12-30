import { MigrationInterface, QueryRunner } from 'typeorm';

// مجموعات المستخدمين + بيانات المستخدم الجديدة. المستخدمين الحاليين بيتوزعوا على مجموعة حسب الـ role
// ومجموعاتهم من غير صلاحيات، فمفيش أي تغيير في اللي يقدروا يعملوه
export class AddUserAccounts1804200000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "user_groups" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "nameAr" varchar NOT NULL UNIQUE,
      "nameEn" varchar NOT NULL,
      "role" varchar NOT NULL,
      "permissions" text[] NOT NULL DEFAULT '{}')`);
    await q.query(`ALTER TABLE "users"
      ADD "username" varchar UNIQUE,
      ADD "nameEn" varchar,
      ADD "nameAr" varchar,
      ADD "contactEmail" varchar,
      ADD "phone" varchar,
      ADD "notes" text,
      ADD "groupId" uuid REFERENCES "user_groups"("id")`);
    await q.query(`INSERT INTO "user_groups" ("nameAr", "nameEn", "role") VALUES
      ('مديرو النظام', 'Administrators', 'admin'),
      ('الأطباء', 'Doctors', 'doctor'),
      ('التمريض', 'Nurses', 'nurse'),
      ('الاستقبال', 'Reception', 'receptionist'),
      ('الصيادلة', 'Pharmacists', 'pharmacist'),
      ('فنيو المعمل', 'Lab technicians', 'lab_tech'),
      ('الأشعة', 'Radiologists', 'radiologist'),
      ('بنك الدم', 'Blood bank', 'blood_bank')`);
    await q.query(`UPDATE "users" u SET "nameAr" = u."fullName", "contactEmail" = u."email", "groupId" = g."id"
      FROM "user_groups" g WHERE g."role" = u."role"::text`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "users" DROP COLUMN "groupId", DROP COLUMN "notes", DROP COLUMN "phone",
      DROP COLUMN "contactEmail", DROP COLUMN "nameAr", DROP COLUMN "nameEn", DROP COLUMN "username"`);
    await q.query(`DROP TABLE "user_groups"`);
  }
}
