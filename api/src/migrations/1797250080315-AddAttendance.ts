import { MigrationInterface, QueryRunner } from "typeorm";

export class AddAttendance1797250080315 implements MigrationInterface {
    name = 'AddAttendance1797250080315'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."attendance_overtimestatus_enum" AS ENUM('none', 'pending', 'approved', 'rejected')`);
        await queryRunner.query(`CREATE TABLE "attendance" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "shiftDate" date NOT NULL, "checkIn" TIMESTAMP WITH TIME ZONE NOT NULL, "checkOut" TIMESTAMP WITH TIME ZONE, "lateMinutes" integer NOT NULL DEFAULT '0', "earlyLeaveMinutes" integer NOT NULL DEFAULT '0', "overtimeMinutes" integer NOT NULL DEFAULT '0', "overtimeStatus" "public"."attendance_overtimestatus_enum" NOT NULL DEFAULT 'none', "recordedBy" character varying, "editedBy" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "employeeId" uuid, CONSTRAINT "UQ_a874a3b93809102bd62d9b850c8" UNIQUE ("employeeId", "shiftDate"), CONSTRAINT "PK_ee0ffe42c1f1a01e72b725c0cb2" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "attendance" ADD CONSTRAINT "FK_07731c02b0333dc9b2678f98213" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "attendance" DROP CONSTRAINT "FK_07731c02b0333dc9b2678f98213"`);
        await queryRunner.query(`DROP TABLE "attendance"`);
        await queryRunner.query(`DROP TYPE "public"."attendance_overtimestatus_enum"`);
    }

}
