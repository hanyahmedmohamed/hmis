import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSurgeryRegistration1802304000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "admissions" ADD COLUMN "registration" jsonb');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "admissions" DROP COLUMN "registration"');
  }
}
