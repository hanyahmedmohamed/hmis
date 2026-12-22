import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddVisitAppointment1800403200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "visits" ADD COLUMN IF NOT EXISTS "appointmentId" uuid REFERENCES "appointments"("id")');
    // موعد واحد = زيارة واحدة بس (يمنع تسجيل الوصول مرتين)
    await q.query('CREATE UNIQUE INDEX IF NOT EXISTS "visits_appointment_uq" ON "visits" ("appointmentId") WHERE "appointmentId" IS NOT NULL');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP INDEX IF EXISTS "visits_appointment_uq"');
    await q.query('ALTER TABLE "visits" DROP COLUMN IF EXISTS "appointmentId"');
  }
}
