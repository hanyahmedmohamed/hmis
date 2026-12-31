import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEta1804900000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('CREATE TABLE IF NOT EXISTS "eta_settings" ("id" int PRIMARY KEY, "data" jsonb NOT NULL)');
    await q.query('CREATE TABLE IF NOT EXISTS "eta_parties" ("name" varchar PRIMARY KEY, "data" jsonb NOT NULL)');
  }
  async down(q: QueryRunner) {
    await q.query('DROP TABLE IF EXISTS "eta_parties", "eta_settings"');
  }
}
