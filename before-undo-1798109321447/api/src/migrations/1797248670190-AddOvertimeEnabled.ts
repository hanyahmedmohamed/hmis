import { MigrationInterface, QueryRunner } from "typeorm";

export class AddOvertimeEnabled1797248670190 implements MigrationInterface {
    name = 'AddOvertimeEnabled1797248670190'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "work_schedules" ADD COLUMN IF NOT EXISTS "graceMinutes" integer NOT NULL DEFAULT '0'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "work_schedules" DROP COLUMN "graceMinutes"`);
    }

}
