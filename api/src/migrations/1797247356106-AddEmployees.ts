import { MigrationInterface, QueryRunner } from "typeorm";

export class AddEmployees1797247356106 implements MigrationInterface {
    name = 'AddEmployees1797247356106'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "employees" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying NOT NULL, "fullName" character varying NOT NULL, "department" character varying NOT NULL, "jobTitle" character varying NOT NULL, "isActive" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "userId" uuid, CONSTRAINT "UQ_2f88c4dff473076e55ca2568d51" UNIQUE ("code"), CONSTRAINT "REL_737991e10350d9626f592894ce" UNIQUE ("userId"), CONSTRAINT "PK_b9535a98350d5b26e7eb0c26af4" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "work_schedules" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "dayOfWeek" integer NOT NULL, "startTime" TIME NOT NULL, "endTime" TIME NOT NULL, "graceMinutes" integer NOT NULL DEFAULT '0', "employeeId" uuid, CONSTRAINT "UQ_f24a20c9c355aa79d67c93c0a1a" UNIQUE ("employeeId", "dayOfWeek"), CONSTRAINT "PK_f5251879700e5ca0d2e353fa34f" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "employees" ADD CONSTRAINT "FK_737991e10350d9626f592894cef" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "work_schedules" ADD CONSTRAINT "FK_a87dbb92dd7ca854dffdede9710" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "work_schedules" DROP CONSTRAINT "FK_a87dbb92dd7ca854dffdede9710"`);
        await queryRunner.query(`ALTER TABLE "employees" DROP CONSTRAINT "FK_737991e10350d9626f592894cef"`);
        await queryRunner.query(`DROP TABLE "work_schedules"`);
        await queryRunner.query(`DROP TABLE "employees"`);
    }

}
