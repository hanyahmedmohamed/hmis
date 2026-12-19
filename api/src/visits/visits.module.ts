import { ProfileController } from './profile.controller';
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
  @IsString() @MinLength(2) complaint: string;
  @IsOptional() @IsInt() @Min(1) @Max(5) triage?: number;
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
type U = { user: { email: string; role: string } };

@Controller('visits')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class VisitsController {
  constructor(private db: DataSource) {}

  @Get()
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  async list(@Req() req: U, @Query('patientId', new ParseUUIDPipe({ optional: true })) patientId?: string) {
    const rows = await this.db.query(
      `SELECT v.*, p."fullName", p."mrn" FROM "visits" v JOIN "patients" p ON p."id" = v."patientId"
       WHERE ($1::uuid IS NULL OR v."patientId" = $1::uuid)
       ORDER BY (v."status" = 'done'), (v."type" = 'emergency') DESC, v."triage" NULLS LAST, v."createdAt" DESC LIMIT 100`,
      [patientId ?? null],
    );
    if (req.user.role !== Role.Receptionist) return rows;
    return rows.map((r: object) => ({ ...r, diagnosis: null, treatment: null }));
  }

  @Post()
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  async create(@Body() d: VisitDto, @Req() req: U) {
    await this.db.query('INSERT INTO "visits" ("patientId", "type", "complaint", "triage", "createdBy") VALUES ($1, $2, $3, $4, $5)',
      [d.patientId, d.type, d.complaint, d.type === 'emergency' ? (d.triage ?? 3) : null, req.user.email]);
    return { ok: true };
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


