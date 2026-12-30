import { ProfileController } from './profile.controller';
import { chargeVisit } from '../appointments/visit-price';
import { BadRequestException, Body, Controller, Get, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, Min, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';

export class VisitDto {
  @IsUUID() patientId: string;
  @IsIn(['clinic', 'emergency']) type: string;
  @IsOptional() @IsUUID() clinicId?: string;
  @IsString() @MinLength(2) complaint: string;
  @IsOptional() @IsInt() @Min(1) @Max(5) triage?: number;
}
export class CheckInDto {
  @IsOptional() @IsString() @MinLength(2) complaint?: string;
}
export class VitalsDto {
  @IsOptional() @Matches(/^\d{2,3}\/\d{2,3}$/) bp?: string;
  @IsOptional() @IsInt() @Min(20) @Max(300) pulse?: number;
  @IsOptional() @IsNumber() @Min(30) @Max(45) temp?: number;
  @IsOptional() @IsInt() @Min(30) @Max(100) spo2?: number;
}
export class CloseDto {
  @IsString() @MinLength(2) diagnosis: string;
  @IsString() @MinLength(2) treatment: string;
}
export class VisitRxDto {
  @IsUUID() drugId: string;
  @IsInt() @Min(1) quantity: number;
  @IsOptional() @IsString() instructions?: string;
}
type U = { user: { email: string; role: string; roles: string[] } };

@Controller('visits')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class VisitsController {
  constructor(private db: DataSource) {}

  @Get()
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  async list(
    @Req() req: U,
    @Query('patientId', new ParseUUIDPipe({ optional: true })) patientId?: string,
    @Query('clinicId', new ParseUUIDPipe({ optional: true })) clinicId?: string,
  ) {
    const rows = await this.db.query(
      `SELECT v.*, p."fullName", p."mrn", c."name" AS "clinicName" FROM "visits" v JOIN "patients" p ON p."id" = v."patientId"
       LEFT JOIN "clinics" c ON c."id" = v."clinicId"
       WHERE ($1::uuid IS NULL OR v."patientId" = $1::uuid) AND ($2::uuid IS NULL OR v."clinicId" = $2::uuid)
       ORDER BY (v."status" = 'done'), (v."type" = 'emergency') DESC, v."triage" NULLS LAST, v."createdAt" DESC LIMIT 100`,
      [patientId ?? null, clinicId ?? null],
    );
    // الإخفاء للي شغله استقبال بس
    if (req.user.roles.some((r: string) => r !== Role.Receptionist)) return rows;
    return rows.map((r: object) => ({ ...r, diagnosis: null, treatment: null }));
  }

  @Post()
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  async create(@Body() d: VisitDto, @Req() req: U) {
    let clinicId: string | null = null;
    if (d.type === 'clinic' && d.clinicId) {
      const [clinic] = await this.db.query('SELECT "isActive" FROM "clinics" WHERE "id" = $1', [d.clinicId]);
      if (!clinic) throw new BadRequestException('العيادة غير موجودة');
      if (!clinic.isActive) throw new BadRequestException('العيادة موقوفة');
      clinicId = d.clinicId;
    }
    await this.db.query(`INSERT INTO "visits" ("patientId", "type", "complaint", "triage", "createdBy", "clinicId", "companyId") VALUES ($1, $2, $3, $4, $5, $6, (SELECT COALESCE("companyId", (SELECT "id" FROM "companies" WHERE "isCash" LIMIT 1)) FROM "patients" WHERE "id" = $1))`,
      [d.patientId, d.type, d.complaint, d.type === 'emergency' ? (d.triage ?? 3) : null, req.user.email, clinicId]);
    return { ok: true };
  }

  // تسجيل وصول مريض عنده موعد محجوز: بيفتح زيارة وبيقفل الموعد
  @Post('from-appointment/:id')
  @Roles(Role.Admin, Role.Receptionist)
  async fromAppointment(@Param('id', ParseUUIDPipe) id: string, @Body() d: CheckInDto, @Req() req: U) {
    return this.db.transaction(async (m) => {
      const [appt] = await m.query(
        'SELECT "id", "patientId", "doctorId", "startsAt", "status", "notes", "booking" FROM "appointments" WHERE "id" = $1 FOR UPDATE',
        [id],
      );
      if (!appt) throw new BadRequestException('الموعد غير موجود');
      if (appt.status !== 'booked') throw new BadRequestException('الموعد مش محجوز (اتلغى أو اتسجل وصوله قبل كده)');

      // نعرف العيادة من جدول الدكتور في يوم وساعة الموعد (بتوقيت القاهرة)
      const [slot] = await m.query(
        `SELECT s."clinicId" FROM "doctor_schedules" s
         WHERE s."doctorId" = $1 AND s."clinicId" IS NOT NULL
           AND s."dayOfWeek" = EXTRACT(DOW FROM ($2::timestamptz AT TIME ZONE 'Africa/Cairo'))::int
           AND s."startTime" <= ($2::timestamptz AT TIME ZONE 'Africa/Cairo')::time
           AND s."endTime" > ($2::timestamptz AT TIME ZONE 'Africa/Cairo')::time
         LIMIT 1`,
        [appt.doctorId, appt.startsAt],
      );

      const complaint = d.complaint?.trim() || appt.notes || 'كشف بموعد مسبق';
      const [visit] = await m.query(
        `INSERT INTO "visits" ("patientId", "type", "complaint", "createdBy", "clinicId", "appointmentId", "assignedDoctorId", "booking", "companyId", "copayPct") VALUES ($1, 'clinic', $2, $3, $4, $5, $6, $7::jsonb, COALESCE($8::uuid, (SELECT COALESCE("companyId", (SELECT "id" FROM "companies" WHERE "isCash" LIMIT 1)) FROM "patients" WHERE "id" = $1)), $9) RETURNING "id"`,
        [appt.patientId, complaint, req.user.email, appt.booking?.clinicId ?? slot?.clinicId ?? null, id, appt.doctorId,
          appt.booking ? JSON.stringify({ ...appt.booking, present: true }) : null, appt.booking?.companyId ?? null, appt.booking?.copayPct ?? null],
      );
      await chargeVisit(m, visit.id, req.user.email);
      await m.query('UPDATE "appointments" SET "status" = \'completed\' WHERE "id" = $1', [id]);
      return { ok: true, visitId: visit.id };
    });
  }

  @Post(':id/prescribe')
  @Roles(Role.Admin, Role.Doctor)
  async prescribe(@Param('id', ParseUUIDPipe) id: string, @Body() d: VisitRxDto, @Req() req: U) {
    const [visit] = await this.db.query('SELECT "id", "patientId", "status" FROM "visits" WHERE "id" = $1', [id]);
    if (!visit || visit.status !== 'waiting') throw new BadRequestException('الزيارة مقفولة أو مش موجودة');
    const [doctor] = await this.db.query('SELECT d."id" FROM "doctors" d JOIN "users" u ON u."id" = d."userId" WHERE u."email" = $1', [req.user.email]);
    if (!doctor) throw new BadRequestException('حسابك مش مسجل في جدول الأطباء');
    await this.db.transaction(async (m) => {
      const [rx] = await m.query('INSERT INTO "prescriptions" ("patientId", "doctorId", "visitId") VALUES ($1, $2, $3) RETURNING "id"', [visit.patientId, doctor.id, id]);
      await m.query('INSERT INTO "prescription_items" ("prescriptionId", "drugId", "quantity", "instructions") VALUES ($1, $2, $3, $4)', [rx.id, d.drugId, d.quantity, d.instructions ?? null]);
    });
    return { ok: true };
  }

  @Patch(':id/vitals')
  @Roles(Role.Admin, Role.Doctor, Role.Nurse)
  async vitals(@Param('id', ParseUUIDPipe) id: string, @Body() d: VitalsDto) {
    const rows = await this.db.query(
      `WITH u AS (UPDATE "visits" SET "bp" = COALESCE($2, "bp"), "pulse" = COALESCE($3, "pulse"), "temp" = COALESCE($4, "temp"), "spo2" = COALESCE($5, "spo2")
       WHERE "id" = $1 AND "status" = 'waiting' RETURNING "id") SELECT "id" FROM u`,
      [id, d.bp ?? null, d.pulse ?? null, d.temp ?? null, d.spo2 ?? null]);
    if (!rows.length) throw new BadRequestException('الزيارة مقفولة أو مش موجودة');
    return { ok: true };
  }

  @Patch(':id/close')
  @Roles(Role.Admin, Role.Doctor)
  async close(@Param('id', ParseUUIDPipe) id: string, @Body() d: CloseDto, @Req() req: U) {
    const rows = await this.db.query(
      `WITH u AS (UPDATE "visits" SET "diagnosis" = $2, "treatment" = $3, "doctorEmail" = $4, "status" = 'done'
       WHERE "id" = $1 AND "status" = 'waiting' RETURNING "id") SELECT "id" FROM u`,
      [id, d.diagnosis, d.treatment, req.user.email]);
    if (!rows.length) throw new BadRequestException('الزيارة مقفولة أو مش موجودة');
    return { ok: true };
  }
}

@Module({ controllers: [VisitsController, ProfileController] })
export class VisitsModule {}
