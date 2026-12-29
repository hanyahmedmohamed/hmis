import { MigrationInterface, QueryRunner } from 'typeorm';

// نسبة تحمّل خاصة بالزيارة أو الدخول، بتغلب على عقد الشركة. NULL = حسب العقد
export class AddVisitCopayPct1803513600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    for (const t of ['visits', 'admissions']) {
      await q.query(`ALTER TABLE "${t}" ADD COLUMN IF NOT EXISTS "copayPct" numeric(5,2) CHECK ("copayPct" BETWEEN 0 AND 100)`);
    }
  }
  async down(q: QueryRunner): Promise<void> {
    for (const t of ['visits', 'admissions']) await q.query(`ALTER TABLE "${t}" DROP COLUMN "copayPct"`);
  }
}
