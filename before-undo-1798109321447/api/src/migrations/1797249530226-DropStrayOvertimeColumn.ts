import { MigrationInterface, QueryRunner } from "typeorm";

export class DropStrayOvertimeColumn1797249530226 implements MigrationInterface {
    name = 'DropStrayOvertimeColumn1797249530226'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "work_schedules" DROP COLUMN IF EXISTS "overtimeEnabled"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "work_schedules" ADD "overtimeEnabled" boolean NOT NULL DEFAULT false`);
    }

}
