import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPatientDetails1800662400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "patients" ADD COLUMN "fullNameEn" varchar, ADD COLUMN "isVip" boolean NOT NULL DEFAULT false, ADD COLUMN "companyId" uuid REFERENCES "companies"("id"), ADD COLUMN "details" jsonb, ADD COLUMN "photo" text');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "patients" DROP COLUMN "fullNameEn", DROP COLUMN "isVip", DROP COLUMN "companyId", DROP COLUMN "details", DROP COLUMN "photo"');
  }
}
