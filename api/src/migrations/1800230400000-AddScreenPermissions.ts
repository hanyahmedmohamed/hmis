import { MigrationInterface, QueryRunner } from 'typeorm';

// المستخدمين الحاليين ياخدوا كل الشاشات عشان الشغل مايقفش، والأدمن يشيل اللي عايزه
export class AddScreenPermissions1800230400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `UPDATE "users" SET "permissions" = ARRAY(SELECT DISTINCT unnest("permissions" || $1::text[])) WHERE "role" <> 'admin'`,
      [['screen.accounts', 'screen.adjustments', 'screen.appointments', 'screen.attendance', 'screen.attendance-report', 'screen.bloodbank', 'screen.catalog', 'screen.categories', 'screen.claims', 'screen.companies', 'screen.dispense', 'screen.doctors', 'screen.employees', 'screen.insurance', 'screen.inventory', 'screen.invoices', 'screen.issues', 'screen.issues-dispense', 'screen.items', 'screen.lab', 'screen.orders-in', 'screen.orders-out', 'screen.patients', 'screen.payroll', 'screen.pharmacy', 'screen.prices', 'screen.pricing-tiers', 'screen.purchase-orders', 'screen.purchase-requests', 'screen.purchases', 'screen.radiology', 'screen.returns', 'screen.stock-reports', 'screen.stores', 'screen.supplier-accounts', 'screen.surgery', 'screen.visits', 'screen.wards']],
    );
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(
      `UPDATE "users" SET "permissions" = ARRAY(SELECT p FROM unnest("permissions") p WHERE p NOT LIKE 'screen.%')`,
    );
  }
}
