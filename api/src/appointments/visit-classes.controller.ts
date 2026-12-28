import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export class VisitClassDto {
  @IsString() @MinLength(2) @MaxLength(80) name: string;
  @IsOptional() @IsUUID() doctorId?: string;
}

@Controller('visit-classes')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class VisitClassesController {
  constructor(private db: DataSource) {}

  @Get()
  @RequirePermissions(Permission.PricesManage)
  async all() {
    const [classes, doctors] = await Promise.all([
      this.db.query(`SELECT c."id", c."name", c."isActive", c."doctorId", u."fullName" AS "doctor", s."name" AS "service"
        FROM "visit_classes" c JOIN "price_list" s ON s."id" = c."serviceId"
        LEFT JOIN "doctors" d ON d."id" = c."doctorId" LEFT JOIN "users" u ON u."id" = d."userId" ORDER BY c."name", u."fullName" NULLS FIRST`),
      this.db.query('SELECT d."id", u."fullName" AS "name" FROM "doctors" d JOIN "users" u ON u."id" = d."userId" ORDER BY u."fullName"'),
    ]);
    return { classes, doctors };
  }

  @Post()
  @RequirePermissions(Permission.PricesManage)
  async add(@Body() d: VisitClassDto) {
    const name = d.name.trim();
    let service = 'كشف ' + name;
    if (d.doctorId) {
      const [doc] = await this.db.query('SELECT u."fullName" FROM "doctors" d JOIN "users" u ON u."id" = d."userId" WHERE d."id" = $1', [d.doctorId]);
      if (!doc) throw new BadRequestException('الدكتور مش موجود');
      service += ' - ' + doc.fullName;
    }
    const [dup] = await this.db.query('SELECT 1 AS "x" FROM "visit_classes" WHERE "name" = $1 AND "doctorId" IS NOT DISTINCT FROM $2::uuid', [name, d.doctorId ?? null]);
    if (dup) throw new BadRequestException('التصنيف موجود قبل كده');
    await this.db.transaction(async (m) => {
      await m.query(`INSERT INTO "price_list" ("code", "name", "category", "price")
        VALUES ('VK-' || upper(substr(gen_random_uuid()::text, 1, 8)), $1, 'عيادات', 0) ON CONFLICT ("name") DO NOTHING`, [service]);
      const [s] = await m.query('SELECT "id" FROM "price_list" WHERE "name" = $1', [service]);
      const [used] = await m.query('SELECT 1 AS "x" FROM "visit_classes" WHERE "serviceId" = $1', [s.id]);
      if (used) throw new BadRequestException('فيه تصنيف تاني بنفس اسم الخدمة');
      await m.query('INSERT INTO "visit_classes" ("name", "serviceId", "doctorId") VALUES ($1, $2, $3)', [name, s.id, d.doctorId ?? null]);
    });
    return { ok: true };
  }

  @Patch(':id')
  @RequirePermissions(Permission.PricesManage)
  async toggle(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query('UPDATE "visit_classes" SET "isActive" = NOT "isActive" WHERE "id" = $1', [id]);
    return { ok: true };
  }
}
