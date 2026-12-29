import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsBoolean, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { AppointmentsService } from './appointments.service';
import { chargeVisit, quoteVisit } from './visit-price';
import { changeCompany } from '../patients/change-company';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^\d{2}:\d{2}$/;

export class BookingDto {
  @IsUUID('all', { message: 'المريض مطلوب' }) patientId: string;
  @IsUUID('all', { message: 'العيادة مطلوبة' }) clinicId: string;
  @Matches(DATE, { message: 'تاريخ الزيارة مطلوب' }) date: string;
  @IsString() @Matches(/^\d{2}:\d{2}-\d{2}:\d{2}$/, { message: 'الدوام مطلوب' }) shift: string;
  @IsUUID('all', { message: 'الطبيب مطلوب' }) doctorId: string;
  @IsUUID('all', { message: 'نوع الكشف مطلوب' }) visitTypeId: string;
  @IsOptional() @IsUUID() insurerId?: string;
  @IsUUID('all', { message: 'التعاقد مطلوب' }) companyId: string;
  @IsOptional() @IsString() @MaxLength(200) referrer?: string;
  @IsOptional() @IsString() @MaxLength(200) employer?: string;
  @IsOptional() @IsString() @MaxLength(100) cardNo?: string;
  @IsOptional() @Matches(DATE) cardExpiry?: string;
  @IsOptional() @IsNumber() fee?: number; // السيرفر هو اللي بيحسبها
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsOptional() @Matches(HHMM) time?: string;
  @IsOptional() @IsBoolean() present?: boolean;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) copayPct?: number;
}
export class ContractDto {
  @IsUUID('all', { message: 'التعاقد مطلوب' }) companyId: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) copayPct?: number;
}
type U = { user: { email: string; role: string; permissions?: string[] } };

// تعديل التحمّل للأدمن، أو لمستخدم معاه صلاحية تعديل التحمّل
const checkCopay = (d: { copayPct?: number }, { user }: U) => {
  if (d.copayPct != null && user.role !== Role.Admin && !user.permissions?.includes('screen.edit-copay')) {
    throw new ForbiddenException('مالكش صلاحية تعدّل تحمّل المريض');
  }
};

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const data = (d: BookingDto, q: Awaited<ReturnType<typeof quoteVisit>>) => ({ ...d, ...q });

@Controller('booking')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class BookingController {
  constructor(private db: DataSource, private appointments: AppointmentsService) {}

  @Get('options')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  async options() {
    const [patients, clinics, schedules, insurers, companies, clinicServices] = await Promise.all([
      this.db.query('SELECT "id", "companyId", "mrn" || \' - \' || "fullName" AS "name" FROM "patients" ORDER BY "fullName"'),
      this.db.query('SELECT "id", "name" FROM "clinics" WHERE "isActive" ORDER BY "name"'),
      this.db.query(`SELECT s."clinicId", s."doctorId", s."dayOfWeek", to_char(s."startTime", 'HH24:MI') AS "start", to_char(s."endTime", 'HH24:MI') AS "end",
          u."fullName" AS "doctor", d."slotMinutes"
        FROM "doctor_schedules" s JOIN "doctors" d ON d."id" = s."doctorId" JOIN "users" u ON u."id" = d."userId"
        WHERE s."clinicId" IS NOT NULL ORDER BY s."startTime"`),
      this.db.query('SELECT "id", "name" FROM "insurers" ORDER BY "name"'),
      this.db.query('SELECT "id", "name", "isCash" FROM "companies" ORDER BY "isCash" DESC, "name"'),
      this.db.query('SELECT cs."clinicId", t."id", t."name" FROM "clinic_services" cs JOIN "visit_types" t ON t."id" = cs."visitTypeId" WHERE cs."isActive" AND t."isActive" ORDER BY t."name"'),
    ]);
    return { patients, clinics, schedules, insurers, companies, clinicServices };
  }

  @Get('price')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  price(@Query('clinicId', ParseUUIDPipe) clinicId: string, @Query('visitTypeId', ParseUUIDPipe) visitTypeId: string, @Query('companyId', ParseUUIDPipe) companyId: string, @Query('copayPct') copayPct?: string) {
    const pct = copayPct ? Number(copayPct) : null;
    if (pct != null && !(pct >= 0 && pct <= 100)) throw new BadRequestException('النسبة من 0 إلى 100');
    return quoteVisit(this.db, clinicId, visitTypeId, companyId, pct);
  }

  // المواعيد المحجوزة للدكتور في يوم معين (بتوقيت القاهرة)
  @Get('taken')
  @Roles(Role.Admin, Role.Receptionist)
  async taken(@Query('doctorId', ParseUUIDPipe) doctorId: string, @Query('date') date: string) {
    if (!DATE.test(date)) throw new BadRequestException('التاريخ غلط');
    const rows: { time: string }[] = await this.db.query(
      `SELECT to_char("startsAt" AT TIME ZONE 'Africa/Cairo', 'HH24:MI') AS "time" FROM "appointments"
       WHERE "doctorId" = $1 AND "status" = 'booked' AND ("startsAt" AT TIME ZONE 'Africa/Cairo')::date = $2::date`,
      [doctorId, date]);
    return rows.map((r) => r.time);
  }

  // حجوزات الكول سنتر النهارده، وزيارات العيادة اللي المريض لسه موصلش
  @Get('arrivals')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  arrivals() {
    return this.db.query(
      `SELECT a."id", 'appointment' AS "source", p."fullName" AS "patient", p."mrn", u."fullName" AS "doctor", c."name" AS "clinic",
          to_char(a."startsAt" AT TIME ZONE 'Africa/Cairo', 'HH24:MI') AS "time", concat_ws(' - ', a."booking"->>'visitClass', a."booking"->>'visitType') AS "visitType"
        FROM "appointments" a JOIN "patients" p ON p."id" = a."patientId" JOIN "doctors" d ON d."id" = a."doctorId" JOIN "users" u ON u."id" = d."userId"
        LEFT JOIN "clinics" c ON c."id"::text = a."booking"->>'clinicId'
        WHERE a."status" = 'booked' AND (a."startsAt" AT TIME ZONE 'Africa/Cairo')::date = $1::text::date
      UNION ALL
      SELECT v."id", 'visit', p."fullName", p."mrn", u."fullName", c."name", NULL, concat_ws(' - ', v."booking"->>'visitClass', v."booking"->>'visitType')
        FROM "visits" v JOIN "patients" p ON p."id" = v."patientId" LEFT JOIN "clinics" c ON c."id" = v."clinicId"
        LEFT JOIN "doctors" d ON d."id" = v."assignedDoctorId" LEFT JOIN "users" u ON u."id" = d."userId"
        WHERE v."status" = 'waiting' AND v."booking"->>'present' = 'false' AND v."booking"->>'date' = $1::text
      ORDER BY "time" NULLS LAST`,
      [today()]);
  }

  private async check(d: BookingDto) {
    const [slot] = await this.db.query(
      `SELECT 1 AS "x" FROM "doctor_schedules" WHERE "clinicId" = $1 AND "doctorId" = $2 AND "dayOfWeek" = EXTRACT(DOW FROM $3::date)::int
         AND to_char("startTime", 'HH24:MI') || '-' || to_char("endTime", 'HH24:MI') = $4`,
      [d.clinicId, d.doctorId, d.date, d.shift]);
    if (!slot) throw new BadRequestException('الدكتور مش في جدول العيادة دي في الدوام ده');
    if (d.cardExpiry && d.cardExpiry < d.date) throw new BadRequestException('بطاقة التأمين منتهية في تاريخ الزيارة');
  }

  @Post('appointment')
  @Roles(Role.Admin, Role.Receptionist)
  async appointment(@Body() d: BookingDto, @Req() req: U) {
    checkCopay(d, req);
    if (!d.time) throw new BadRequestException('الوقت مطلوب');
    await this.check(d);
    const [from, to] = d.shift.split('-');
    if (d.time < from || d.time >= to) throw new BadRequestException('الوقت بره الدوام');
    const [{ at }] = await this.db.query(`SELECT ($1::date + $2::time) AT TIME ZONE 'Africa/Cairo' AS "at"`, [d.date, d.time]);
    await this.appointments.create({ patientId: d.patientId, doctorId: d.doctorId, startsAt: new Date(at).toISOString(), notes: d.notes }, data(d, await quoteVisit(this.db, d.clinicId, d.visitTypeId, d.companyId, d.copayPct ?? null)));
    return { ok: true };
  }

  @Post('visit')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  async visit(@Body() d: BookingDto, @Req() req: U) {
    if (d.date !== today()) throw new BadRequestException('زيارة العيادة بتاريخ النهارده بس، ولو الميعاد بعدين استخدم الحجز');
    if (d.present === undefined) throw new BadRequestException('حدد المريض موجود بالعيادة ولا لأ');
    checkCopay(d, req);
    await this.check(d);
    const booking = data(d, await quoteVisit(this.db, d.clinicId, d.visitTypeId, d.companyId, d.copayPct ?? null));
    await this.db.transaction(async (m) => {
      const [visit] = await m.query(
      `INSERT INTO "visits" ("patientId", "type", "complaint", "createdBy", "clinicId", "companyId", "assignedDoctorId", "booking", "copayPct")
       VALUES ($1, 'clinic', $2, $3, $4, $5, $6, $7::jsonb, $8) RETURNING "id"`,
      [d.patientId, d.notes?.trim() || booking.visitType, req.user.email, d.clinicId, d.companyId, d.doctorId, JSON.stringify(booking), booking.copayPct]);
      // لو المريض لسه موصلش، الكشف بينزل عند تأكيد الوصول
      if (d.present) await chargeVisit(m, visit.id, req.user.email);
    });
    return { ok: true };
  }

  // تحديث التعاقد: الشركة ونسبة التحمّل على كل المفتوح للمريض (الصلاحية متسجلة في auth/screens.ts)
  @Patch('contract/:patientId')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  contract(@Param('patientId', ParseUUIDPipe) patientId: string, @Body() d: ContractDto, @Req() req: U) {
    checkCopay(d, req);
    return this.db.transaction(async (m) => {
      const [p] = await m.query('SELECT "id" FROM "patients" WHERE "id" = $1 FOR UPDATE', [patientId]);
      if (!p) throw new BadRequestException('المريض غير موجود');
      const [co] = await m.query('SELECT "isCash" FROM "companies" WHERE "id" = $1', [d.companyId]);
      if (co?.isCash && d.copayPct != null) throw new BadRequestException('التعاقد النقدي مفيهوش نسبة تحمّل');
      const result = await changeCompany(this.db, m, patientId, d.companyId, d.copayPct ?? null);
      await m.query('UPDATE "patients" SET "companyId" = $2 WHERE "id" = $1', [patientId, d.companyId]);
      return result;
    });
  }

  @Post('visit/:id/present')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  async present(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    await this.db.transaction(async (m) => {
      await m.query(`UPDATE "visits" SET "booking" = jsonb_set("booking", '{present}', 'true') WHERE "id" = $1 AND "booking" IS NOT NULL`, [id]);
      await chargeVisit(m, id, req.user.email);
    });
    return { ok: true };
  }
}
