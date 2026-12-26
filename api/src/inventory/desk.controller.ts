import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsDateString, IsIn, IsNumber, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { syncExtras } from './sync-extras';

class TransferDto { @IsUUID() doctorId: string; }
class TypeDto { @IsIn(['clinic', 'emergency']) type: string; }
class FollowDto { @IsUUID() patientId: string; @IsString() @MinLength(3) @MaxLength(2000) note: string; }
class LeaveDto { @IsUUID() doctorId: string; @IsDateString() fromDate: string; @IsDateString() toDate: string; @IsString() @MinLength(3) @MaxLength(300) reason: string; }
class ReservationDto { @IsUUID() patientId: string; @IsDateString() date: string; @IsString() @MinLength(3) @MaxLength(300) note: string; }
class DiscountDto { @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) pct: number; @IsString() @MinLength(3) @MaxLength(300) reason: string; }
class ApprovalDto { @IsIn(['approved', 'rejected']) status: string; @IsString() @MinLength(1) @MaxLength(100) number: string; }
type U = { user: { email: string } };
const ALL = Object.values(Role);

const PATIENTS = 'SELECT "id", "fullName" || \' (\' || "mrn" || \')\' AS "name" FROM "patients" ORDER BY "fullName" LIMIT 1000';
const DOCTORS = 'SELECT d."id", u."email" || \' — \' || d."specialization" AS "name" FROM "doctors" d JOIN "users" u ON u."id" = d."userId" ORDER BY 2';
// بنود لسه متدفعتش ومنزلتش في فاتورة
const OPEN_CHARGES = `SELECT c."id", p."fullName" || ' (' || p."mrn" || ')' AS "patient", c."description", c."qty", c."unitPrice", c."discountPct", c."approvalStatus", c."approvalNo"
  FROM "patient_charges" c JOIN "patients" p ON p."id" = c."patientId" LEFT JOIN "companies" co ON co."id" = c."companyId"
  WHERE c."parentId" IS NULL AND c."status" = 'unpaid' AND c."invoiceId" IS NULL`;

@Controller('desk')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles(...ALL)
export class DeskController {
  constructor(private db: DataSource) {}

  // ---------- الزيارات غير المغلقة: تحويل طبيب وتغيير نوع ----------
  @Get('visits') @Roles(...ALL)
  async visits() {
    const [rows, doctors] = await Promise.all([
      this.db.query(`SELECT v."id", v."type", v."createdAt", v."complaint", p."fullName" || ' (' || p."mrn" || ')' AS "patient", u."email" AS "doctor"
        FROM "visits" v JOIN "patients" p ON p."id" = v."patientId" LEFT JOIN "doctors" d ON d."id" = v."assignedDoctorId" LEFT JOIN "users" u ON u."id" = d."userId"
        WHERE v."status" = 'waiting' ORDER BY v."createdAt" LIMIT 500`),
      this.db.query(DOCTORS),
    ]);
    return { rows, doctors };
  }

  @Post('visits/:id/doctor') @Roles(...ALL)
  async transfer(@Param('id', ParseUUIDPipe) id: string, @Body() d: TransferDto) {
    await this.changeVisit(id, 'assignedDoctorId', d.doctorId);
    return { ok: true };
  }

  @Post('visits/:id/type') @Roles(...ALL)
  async type(@Param('id', ParseUUIDPipe) id: string, @Body() d: TypeDto) {
    await this.changeVisit(id, 'type', d.type);
    return { ok: true };
  }

  private async changeVisit(id: string, column: 'assignedDoctorId' | 'type', value: string) {
    const rows = await this.db.query(
      `WITH u AS (UPDATE "visits" SET "${column}" = $2 WHERE "id" = $1 AND "status" = 'waiting' RETURNING "id") SELECT "id" FROM u`, [id, value]);
    if (!rows.length) throw new BadRequestException('الزيارة مقفولة أو مش موجودة');
  }

  // ---------- المتابعات ----------
  @Get('followups') @Roles(...ALL)
  async followups() {
    const [rows, patients] = await Promise.all([
      this.db.query(`SELECT f."id", f."note", f."createdBy", f."createdAt", p."fullName" || ' (' || p."mrn" || ')' AS "patient"
        FROM "followups" f JOIN "patients" p ON p."id" = f."patientId" ORDER BY f."createdAt" DESC LIMIT 300`),
      this.db.query(PATIENTS),
    ]);
    return { rows, patients };
  }

  @Post('followups') @Roles(Role.Admin, Role.Doctor, Role.Nurse)
  async addFollowup(@Body() d: FollowDto, @Req() req: U) {
    await this.db.query('INSERT INTO "followups" ("patientId", "note", "createdBy") VALUES ($1, $2, $3)', [d.patientId, d.note, req.user.email]);
    return { ok: true };
  }

  // ---------- اعتذارات الأطباء ----------
  @Get('leaves') @Roles(...ALL)
  async leaves() {
    const [rows, doctors] = await Promise.all([
      this.db.query(`SELECT l."id", to_char(l."fromDate", 'YYYY-MM-DD') AS "fromDate", to_char(l."toDate", 'YYYY-MM-DD') AS "toDate", l."reason", u."email" AS "doctor",
          (SELECT count(*)::int FROM "appointments" a WHERE a."doctorId" = l."doctorId" AND a."status" = 'booked'
             AND (a."startsAt" AT TIME ZONE 'Africa/Cairo')::date BETWEEN l."fromDate" AND l."toDate") AS "booked"
        FROM "doctor_leaves" l JOIN "doctors" d ON d."id" = l."doctorId" JOIN "users" u ON u."id" = d."userId" ORDER BY l."fromDate" DESC LIMIT 200`),
      this.db.query(DOCTORS),
    ]);
    return { rows, doctors };
  }

  @Post('leaves') @Roles(...ALL)
  async addLeave(@Body() d: LeaveDto, @Req() req: U) {
    if (d.toDate < d.fromDate) throw new BadRequestException('تاريخ النهاية قبل البداية');
    await this.db.query('INSERT INTO "doctor_leaves" ("doctorId", "fromDate", "toDate", "reason", "createdBy") VALUES ($1, $2, $3, $4, $5)',
      [d.doctorId, d.fromDate, d.toDate, d.reason, req.user.email]);
    return { ok: true };
  }

  @Post('leaves/:id/delete') @Roles(...ALL)
  async removeLeave(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query('DELETE FROM "doctor_leaves" WHERE "id" = $1', [id]);
    return { ok: true };
  }

  // ---------- حجز الإقامة ----------
  @Get('reservations') @Roles(...ALL)
  async reservations() {
    const [rows, patients] = await Promise.all([
      this.db.query(`SELECT r."id", to_char(r."date", 'YYYY-MM-DD') AS "date", r."note", r."status", p."fullName" || ' (' || p."mrn" || ')' AS "patient"
        FROM "stay_reservations" r JOIN "patients" p ON p."id" = r."patientId" ORDER BY (r."status" <> 'booked'), r."date" LIMIT 300`),
      this.db.query(PATIENTS),
    ]);
    return { rows, patients };
  }

  @Post('reservations') @Roles(...ALL)
  async reserve(@Body() d: ReservationDto, @Req() req: U) {
    await this.db.query('INSERT INTO "stay_reservations" ("patientId", "date", "note", "createdBy") VALUES ($1, $2, $3, $4)', [d.patientId, d.date, d.note, req.user.email]);
    return { ok: true };
  }

  @Post('reservations/:id/done') @Roles(...ALL)
  done(@Param('id', ParseUUIDPipe) id: string) { return this.close(id, 'done'); }

  @Post('reservations/:id/cancel') @Roles(...ALL)
  cancel(@Param('id', ParseUUIDPipe) id: string) { return this.close(id, 'cancelled'); }

  private async close(id: string, status: string) {
    await this.db.query(`UPDATE "stay_reservations" SET "status" = $2 WHERE "id" = $1 AND "status" = 'booked'`, [id, status]);
    return { ok: true };
  }

  // ---------- خصومات المرضى ----------
  @Get('discounts') @Roles(...ALL)
  async discounts() {
    return { rows: await this.db.query(`${OPEN_CHARGES} ORDER BY c."createdAt" DESC LIMIT 300`) };
  }

  @Post('discounts/:id') @Roles(...ALL)
  discount(@Param('id', ParseUUIDPipe) id: string, @Body() d: DiscountDto, @Req() req: U) {
    return this.db.transaction(async (m) => {
      const [c] = await m.query('SELECT "visitId", "admissionId", "status", "invoiceId", "parentId" FROM "patient_charges" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!c || c.parentId || c.status !== 'unpaid' || c.invoiceId) throw new BadRequestException('الخصم للبنود غير المدفوعة بس');
      await m.query('UPDATE "patient_charges" SET "discountPct" = $2, "discountReason" = $3, "discountBy" = $4 WHERE "id" = $1', [id, d.pct, d.reason, req.user.email]);
      await syncExtras(m, c.visitId ?? c.admissionId);
      return { ok: true };
    });
  }

  // ---------- موافقات جهات التعاقد ----------
  @Get('approvals') @Roles(...ALL)
  async approvals() {
    return { rows: await this.db.query(`${OPEN_CHARGES} AND NOT COALESCE(co."isCash", true) ORDER BY (c."approvalStatus" IS NOT NULL), c."createdAt" LIMIT 300`) };
  }

  @Post('approvals/:id') @Roles(...ALL)
  async approve(@Param('id', ParseUUIDPipe) id: string, @Body() d: ApprovalDto, @Req() req: U) {
    await this.db.query('UPDATE "patient_charges" SET "approvalStatus" = $2, "approvalNo" = $3, "approvalBy" = $4 WHERE "id" = $1 AND "parentId" IS NULL',
      [id, d.status, d.number, req.user.email]);
    return { ok: true };
  }
}
