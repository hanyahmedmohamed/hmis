import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';

export class CopayRuleDto {
  @IsUUID() companyId: string;
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsUUID() serviceId?: string;
  @IsOptional() @IsIn(['pct', 'amount']) type?: 'pct' | 'amount';
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) value?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) maxCompany?: number;
}

@Controller('copay-rules')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles(Role.Admin)
export class CopayController {
  constructor(private db: DataSource) {}

  @Get('options')
  @Roles(Role.Admin)
  async options() {
    const [companies, services] = await Promise.all([
      this.db.query('SELECT "id", "name" FROM "companies" WHERE NOT "isCash" ORDER BY "name"'),
      this.db.query('SELECT "id", "name", "category" FROM "price_list" ORDER BY "category", "name"'),
    ]);
    const categories = [...new Set<string>([...services.map((s: { category: string }) => s.category), 'إقامة', 'أدوية', 'مستلزمات'])].sort();
    return { companies, services, categories };
  }

  @Get()
  @Roles(Role.Admin)
  list(@Query('companyId', new ParseUUIDPipe()) companyId: string) {
    return this.db.query(
      `SELECT r.*, s."name" AS "serviceName" FROM "copay_rules" r LEFT JOIN "price_list" s ON s."id" = r."serviceId"
       WHERE r."companyId" = $1 ORDER BY r."serviceId" NULLS FIRST, r."category" NULLS FIRST`, [companyId]);
  }

  @Put()
  @Roles(Role.Admin)
  async save(@Body() d: CopayRuleDto) {
    if ((d.type == null) !== (d.value == null)) throw new BadRequestException('اختار نوع التحمّل وقيمته مع بعض');
    if (d.type == null && d.maxCompany == null) throw new BadRequestException('اكتب تحمّل أو حد أقصى');
    if (d.type === 'pct' && d.value! > 100) throw new BadRequestException('النسبة من 0 إلى 100');
    if (d.serviceId && d.maxCompany != null) throw new BadRequestException('الحد الأقصى للعقد أو القسم بس');
    const category = d.serviceId ? null : (d.category ?? null);
    await this.db.query(
      `INSERT INTO "copay_rules" ("companyId", "category", "serviceId", "type", "value", "maxCompany") VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT ("companyId", COALESCE("category", ''), COALESCE("serviceId"::text, ''))
       DO UPDATE SET "type" = $4, "value" = $5, "maxCompany" = $6`,
      [d.companyId, category, d.serviceId ?? null, d.type ?? null, d.value ?? null, d.maxCompany ?? null]);
    return { ok: true };
  }

  @Delete(':id')
  @Roles(Role.Admin)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query('DELETE FROM "copay_rules" WHERE "id" = $1', [id]);
    return { ok: true };
  }
}
