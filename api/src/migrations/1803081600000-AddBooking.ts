import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBooking1803081600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "booking" jsonb');
    await q.query('ALTER TABLE "visits" ADD COLUMN IF NOT EXISTS "booking" jsonb');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "visits" DROP COLUMN "booking"');
    await q.query('ALTER TABLE "appointments" DROP COLUMN "booking"');
  }
}
