import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';

type U = { user: { email: string } };
const TODAY = `(r."createdAt" AT TIME ZONE 'Africa/Cairo')::date = (now() AT TIME ZONE 'Africa/Cairo')::date`;

@Controller('cashier')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles(Role.Admin, Role.Receptionist)
export class CashierController {
  constructor(private db: DataSource) {}

  // البنود الخارجية الكاش اللي لسه متدفعتش، وإيصالات المستخدم النهارده
  @Get('outpatient')
  @Roles(Role.Admin, Role.Receptionist)
  async outpatient(@Req() req: U) {
    const [charges, receipts] = await Promise.all([
      this.db.query(
        `SELECT c."id", c."patientId", c."description", c."qty", p."fullName", p."mrn",
           (SELECT sum(x."qty" * x."unitPrice") FROM "patient_charges" x WHERE (x."id" = c."id" OR x."parentId" = c."id") AND x."status" = 'unpaid') AS "amount"
         FROM "patient_charges" c JOIN "patients" p ON p."id" = c."patientId" LEFT JOIN "companies" co ON co."id" = c."companyId"
         WHERE c."kind" = 'outpatient' AND c."status" = 'unpaid' AND c."parentId" IS NULL AND c."invoiceId" IS NULL AND COALESCE(co."isCash", true)
         ORDER BY p."fullName", c."createdAt" LIMIT 500`),
      this.receipts('r."admissionId" IS NULL', req.user.email),
    ]);
    return { charges, receipts };
  }

  // المرضى المحجوزين ورصيد تحت الحساب لكل واحد، وإيصالات المستخدم النهارده
  @Get('inpatient')
  @Roles(Role.Admin, Role.Receptionist)
  async inpatient(@Req() req: U) {
    const [admissions, receipts] = await Promise.all([
      this.db.query(
        `SELECT a."id", a."admittedAt", p."fullName", p."mrn",
           (SELECT COALESCE(sum(CASE WHEN r."kind" = 'refund' THEN -r."amount" ELSE r."amount" END), 0) FROM "receipts" r WHERE r."admissionId" = a."id")
           - (SELECT COALESCE(sum(y."amount"), 0) FROM "payments" y WHERE y."invoiceId" = a."invoiceId" AND y."method" = 'deposit') AS "balance"
         FROM "admissions" a JOIN "patients" p ON p."id" = a."patientId"
         WHERE a."cancelledAt" IS NULL AND (a."dischargedAt" IS NULL OR a."dischargedAt" > now() - interval '30 days')
         ORDER BY a."dischargedAt" NULLS FIRST, a."admittedAt" DESC LIMIT 200`),
      this.receipts('r."admissionId" IS NOT NULL', req.user.email),
    ]);
    return { admissions, receipts };
  }

  private receipts(where: string, email: string) {
    return this.db.query(
      `SELECT r."id", r."number", r."kind", r."amount", r."createdAt", p."fullName", p."mrn"
       FROM "receipts" r JOIN "patients" p ON p."id" = r."patientId"
       WHERE ${where} AND r."createdBy" = $1 AND ${TODAY} ORDER BY r."createdAt" DESC`,
      [email]);
  }
}
