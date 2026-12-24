import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOperationServices1802044800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE "operation_services" ("operationId" uuid NOT NULL REFERENCES "operation_packages"("serviceId") ON DELETE CASCADE, "serviceId" uuid NOT NULL REFERENCES "price_list"("id"), "qty" int NOT NULL CHECK ("qty" > 0), PRIMARY KEY ("operationId", "serviceId"))');
    // المريض ممكن يعمل أكتر من عملية: العمود بقى قايمة
    await q.query(`UPDATE "admissions" SET "operation" = jsonb_build_array("operation") WHERE jsonb_typeof("operation") = 'object'`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query(`UPDATE "admissions" SET "operation" = "operation"->0 WHERE jsonb_typeof("operation") = 'array'`);
    await q.query('DROP TABLE "operation_services"');
  }
}
