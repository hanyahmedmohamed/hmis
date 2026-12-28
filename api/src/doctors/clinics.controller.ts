import { BadRequestException, Body, ConflictException, Controller, Delete, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsInt, IsOptional, IsString, IsUUID, Matches, Max, Min, MinLength, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class ClinicDto {
  @IsString() @MinLength(2) name: string;
}
export class ClinicPatchDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class ClinicScheduleDto {
  @IsUUID() doctorId: string;
  @IsInt() @Min(0) @Max(6) dayOfWeek: number;
  @Matches(HHMM, { message: 'الوقت لازم يكون بصيغة HH:MM' }) startTime: string;
  @Matches(HHMM, { message: 'الوقت لازم يكون بصيغة HH:MM' }) endTime: string;
}

export class BatchItemDto {
  @IsInt() @Min(0) @Max(6) dayOfWeek: number;
  @Matches(HHMM, { message: 'الوقت لازم يكون بصيغة HH:MM' }) startTime: string;
  @Matches(HHMM, { message: 'الوقت لازم يكون بصيغة HH:MM' }) endTime: string;
}
export class BatchScheduleDto {
  @IsUUID() doctorId: string;
  @IsArray() @IsUUID('all', { each: true }) deleteIds: string[];
  @IsArray() @ValidateNested({ each: true }) @Type(() => BatchItemDto) create: BatchItemDto[];
}

const DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

@Controller('clinics')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class ClinicsController {
  constructor(private db: DataSource) {}

  @Get()
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  list() {
    return this.db.query(
      `SELECT c."id", c."name", c."isActive",
         COALESCE(json_agg(json_build_object(
           'id', s."id", 'doctorId', d."id", 'doctor', u."fullName", 'specialization', d."specialization",
           'dayOfWeek', s."dayOfWeek", 'startTime', to_char(s."startTime", 'HH24:MI'), 'endTime', to_char(s."endTime", 'HH24:MI')
         ) ORDER BY s."dayOfWeek", s."startTime") FILTER (WHERE s."id" IS NOT NULL), '[]') AS "schedules"
       FROM "clinics" c
       LEFT JOIN "doctor_schedules" s ON s."clinicId" = c."id"
       LEFT JOIN "doctors" d ON d."id" = s."doctorId"
       LEFT JOIN "users" u ON u."id" = d."userId"
       GROUP BY c."id" ORDER BY c."isActive" DESC, c."name"`,
    );
  }

  @Post()
  @Roles(Role.Admin)
  async create(@Body() d: ClinicDto) {
    const rows = await this.db.query('INSERT INTO "clinics" ("name") VALUES ($1) ON CONFLICT DO NOTHING RETURNING "id"', [d.name.trim()]);
    if (!rows.length) throw new BadRequestException('العيادة موجودة قبل كده');
    return rows[0];
  }

  @Patch(':id')
  @Roles(Role.Admin)
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() d: ClinicPatchDto) {
    const [clinic] = await this.db.query('SELECT "id" FROM "clinics" WHERE "id" = $1', [id]);
    if (!clinic) throw new NotFoundException('العيادة غير موجودة');
    const name = d.name?.trim() ?? null;
    if (name) {
      const dup = await this.db.query('SELECT 1 FROM "clinics" WHERE lower("name") = lower($1) AND "id" <> $2', [name, id]);
      if (dup.length) throw new BadRequestException('فيه عيادة بنفس الاسم');
    }
    await this.db.query('UPDATE "clinics" SET "name" = COALESCE($2, "name"), "isActive" = COALESCE($3, "isActive") WHERE "id" = $1', [id, name, d.isActive ?? null]);
    if (name) {
      await this.db.query(`UPDATE "price_list" s SET "name" = t."name" || ' - ' || $2::text
        FROM "clinic_services" cs JOIN "visit_types" t ON t."id" = cs."visitTypeId"
        WHERE cs."serviceId" = s."id" AND cs."clinicId" = $1`, [id, name]);
    }
    return { ok: true };
  }

  @Post(':id/schedules')
  @Roles(Role.Admin)
  async addSchedule(@Param('id', ParseUUIDPipe) id: string, @Body() d: ClinicScheduleDto) {
    if (d.endTime <= d.startTime) throw new BadRequestException('وقت النهاية لازم يكون بعد البداية');
    return this.db.transaction(async (m) => {
      const [clinic] = await m.query('SELECT "isActive" FROM "clinics" WHERE "id" = $1', [id]);
      if (!clinic) throw new NotFoundException('العيادة غير موجودة');
      if (!clinic.isActive) throw new BadRequestException('العيادة موقوفة');
      const [doc] = await m.query('SELECT "id" FROM "doctors" WHERE "id" = $1', [d.doctorId]);
      if (!doc) throw new BadRequestException('الدكتور غير موجود');

      await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['sched:' + d.doctorId]);

      const [orphan] = await m.query(
        'SELECT "id" FROM "doctor_schedules" WHERE "doctorId" = $1 AND "dayOfWeek" = $2 AND "startTime" = $3::time AND "endTime" = $4::time AND "clinicId" IS NULL LIMIT 1',
        [d.doctorId, d.dayOfWeek, d.startTime, d.endTime],
      );
      if (orphan) {
        await m.query('UPDATE "doctor_schedules" SET "clinicId" = $2 WHERE "id" = $1', [orphan.id, id]);
        return { id: orphan.id };
      }

      const clash = await m.query(
        'SELECT 1 FROM "doctor_schedules" WHERE "doctorId" = $1 AND "dayOfWeek" = $2 AND "startTime" < $4::time AND "endTime" > $3::time LIMIT 1',
        [d.doctorId, d.dayOfWeek, d.startTime, d.endTime],
      );
      if (clash.length) throw new ConflictException('الدكتور عنده جدول متداخل مع الوقت ده في نفس اليوم');

      const rows = await m.query(
        'INSERT INTO "doctor_schedules" ("doctorId", "dayOfWeek", "startTime", "endTime", "clinicId") VALUES ($1, $2, $3, $4, $5) RETURNING "id"',
        [d.doctorId, d.dayOfWeek, d.startTime, d.endTime, id],
      );
      return rows[0];
    });
  }

  // حفظ جدول دكتور كامل مرة واحدة: كله ينجح أو كله يتلغي (transaction)
  @Post(':id/schedules/batch')
  @Roles(Role.Admin)
  async saveBatch(@Param('id', ParseUUIDPipe) id: string, @Body() d: BatchScheduleDto) {
    for (const x of d.create) {
      if (x.endTime <= x.startTime) throw new BadRequestException(`يوم ${DAYS[x.dayOfWeek]}: وقت النهاية لازم يكون بعد البداية`);
    }
    return this.db.transaction(async (m) => {
      const [clinic] = await m.query('SELECT "isActive" FROM "clinics" WHERE "id" = $1', [id]);
      if (!clinic) throw new NotFoundException('العيادة غير موجودة');
      if (d.create.length && !clinic.isActive) throw new BadRequestException('العيادة موقوفة');
      const [doc] = await m.query('SELECT "id" FROM "doctors" WHERE "id" = $1', [d.doctorId]);
      if (!doc) throw new BadRequestException('الدكتور غير موجود');

      await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['sched:' + d.doctorId]);

      if (d.deleteIds.length) {
        await m.query('DELETE FROM "doctor_schedules" WHERE "id" = ANY($1::uuid[]) AND "clinicId" = $2 AND "doctorId" = $3', [d.deleteIds, id, d.doctorId]);
      }

      for (const x of d.create) {
        // جداول قديمة للدكتور من غير عيادة وبتتداخل مع الجديد: بتتشال وتتبدل بالجديد
        await m.query(
          'DELETE FROM "doctor_schedules" WHERE "doctorId" = $1 AND "dayOfWeek" = $2 AND "clinicId" IS NULL AND "startTime" < $4::time AND "endTime" > $3::time',
          [d.doctorId, x.dayOfWeek, x.startTime, x.endTime],
        );
        const [clash] = await m.query(
          `SELECT cl."name", to_char(s."startTime", 'HH24:MI') AS "st", to_char(s."endTime", 'HH24:MI') AS "en"
           FROM "doctor_schedules" s LEFT JOIN "clinics" cl ON cl."id" = s."clinicId"
           WHERE s."doctorId" = $1 AND s."dayOfWeek" = $2 AND s."startTime" < $4::time AND s."endTime" > $3::time LIMIT 1`,
          [d.doctorId, x.dayOfWeek, x.startTime, x.endTime],
        );
        if (clash) {
          throw new ConflictException(`يوم ${DAYS[x.dayOfWeek]}: الدكتور عنده جدول متداخل${clash.name ? ' في ' + clash.name : ''} (${clash.st} - ${clash.en})`);
        }
        await m.query(
          'INSERT INTO "doctor_schedules" ("doctorId", "dayOfWeek", "startTime", "endTime", "clinicId") VALUES ($1, $2, $3, $4, $5)',
          [d.doctorId, x.dayOfWeek, x.startTime, x.endTime, id],
        );
      }
      return { ok: true };
    });
  }

  @Delete('schedules/:scheduleId')
  @Roles(Role.Admin)
  async removeSchedule(@Param('scheduleId', ParseUUIDPipe) scheduleId: string) {
    const [s] = await this.db.query('SELECT "id" FROM "doctor_schedules" WHERE "id" = $1', [scheduleId]);
    if (!s) throw new NotFoundException('الجدول غير موجود');
    await this.db.query('DELETE FROM "doctor_schedules" WHERE "id" = $1', [scheduleId]);
    return { ok: true };
  }
}
