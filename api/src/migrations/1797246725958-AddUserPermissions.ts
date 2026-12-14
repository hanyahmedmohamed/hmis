import { MigrationInterface, QueryRunner } from "typeorm";

export class AddUserPermissions1797246725958 implements MigrationInterface {
    name = 'AddUserPermissions1797246725958'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" ADD "permissions" text array NOT NULL DEFAULT '{}'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "permissions"`);
    }

}
