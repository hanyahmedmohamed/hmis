import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { Department, DEPARTMENTS } from './clearances';

export class OrderDto {
  @IsOptional() @IsString() @MaxLength(500) notes?: string;
}
type U = { user: { email: string } };
const ALL = Object.values(Role);

@Controller('discharge')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class DischargeController {
  constructor(private db: DataSource) {}

  @Get()
  @Roles(...ALL)
  async list() {
    const rows = await this.db.query(
      `SELECT a."id", a."admittedAt", a."dischargeOrder", a."clearances", p."fullName", p."mrn"
       FROM "admissions" a JOIN "patients" p ON p."id" = a."patientId" WHERE a."dischargedAt" IS NULL ORDER BY a."admittedAt"`);
    return { rows, departments: DEPARTMENTS };
  }

  @Post(':id/order')
  @Roles(Role.Admin, Role.Doctor)
  order(@Param('id', ParseUUIDPipe) id: string, @Body() d: OrderDto, @Req() req: U) {
    return this.db.transaction(async (m) => {
      const a = await this.open(m, id);
      if (a.dischargeOrder) throw new BadRequestException('أمر الخروج مكتوب بالفعل');
      await m.query(`UPDATE "admissions" SET "dischargeOrder" = $2::jsonb, "clearances" = '{}'::jsonb WHERE "id" = $1`,
        [id, JSON.stringify({ by: req.user.email, at: new Date().toISOString(), notes: d.notes ?? '' })]);
      return { ok: true };
    });
  }

  // إلغاء أمر الخروج بيمسح الاعتمادات
  @Post(':id/order/cancel')
  @Roles(Role.Admin, Role.Doctor)
  cancelOrder(@Param('id', ParseUUIDPipe) id: string) {
    return this.db.transaction(async (m) => {
      await this.open(m, id);
      await m.query(`UPDATE "admissions" SET "dischargeOrder" = NULL, "clearances" = '{}'::jsonb WHERE "id" = $1`, [id]);
      return { ok: true };
    });
  }

  @Post(':id/clear/nursing') @Roles(...ALL)
  nursing(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) { return this.clear(id, 'nursing', req.user.email); }

  @Post(':id/clear/pharmacy') @Roles(...ALL)
  pharmacy(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) { return this.clear(id, 'pharmacy', req.user.email); }

  @Post(':id/clear/lab') @Roles(...ALL)
  lab(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) { return this.clear(id, 'lab', req.user.email); }

  @Post(':id/clear/radiology') @Roles(...ALL)
  radiology(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) { return this.clear(id, 'radiology', req.user.email); }

  @Post(':id/clear/accounts') @Roles(...ALL)
  accounts(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) { return this.clear(id, 'accounts', req.user.email); }

  private clear(id: string, dept: Department, by: string) {
    return this.db.transaction(async (m) => {
      const a = await this.open(m, id);
      if (!a.dischargeOrder) throw new BadRequestException('مفيش أمر خروج من الطبيب');
      if (dept === 'accounts' && Object.keys(DEPARTMENTS).some((d) => d !== 'accounts' && !a.clearances?.[d])) {
        throw new BadRequestException('الحسابات بتعتمد بعد باقي الإدارات');
      }
      await m.query(`UPDATE "admissions" SET "clearances" = COALESCE("clearances", '{}'::jsonb) || $2::jsonb WHERE "id" = $1`,
        [id, JSON.stringify({ [dept]: { by, at: new Date().toISOString() } })]);
      return { ok: true };
    });
  }

  private async open(m: EntityManager, id: string) {
    const [a] = await m.query('SELECT "dischargedAt", "dischargeOrder", "clearances" FROM "admissions" WHERE "id" = $1 FOR UPDATE', [id]);
    if (!a) throw new NotFoundException('الدخول غير موجود');
    if (a.dischargedAt) throw new BadRequestException('المريض خرج بالفعل');
    return a as { dischargeOrder: unknown; clearances: Record<string, unknown> | null };
  }
}
