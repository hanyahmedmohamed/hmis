import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export class CategoryDto {
  @IsString() @MinLength(2) name: string;
  @IsOptional() @IsString() nameEn?: string;
}
export class CategoryEditDto {
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() nameEn?: string;
}

@Controller('categories')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class CategoriesController {
  constructor(private db: DataSource) {}

  @Get()
  @RequirePermissions(Permission.PricesManage)
  all() {
    return this.db.query(
      `SELECT c."id", c."name", c."nameEn", (SELECT count(*) FROM "price_list" p WHERE p."category" = c."name")::int AS "count"
       FROM "service_categories" c ORDER BY c."name"`,
    );
  }

  @Post()
  @RequirePermissions(Permission.PricesManage)
  async create(@Body() d: CategoryDto) {
    const rows = await this.db.query('INSERT INTO "service_categories" ("name", "nameEn") VALUES ($1, $2::varchar) ON CONFLICT DO NOTHING RETURNING "id"', [d.name.trim(), d.nameEn?.trim() || null]);
    if (!rows.length) throw new BadRequestException('القسم موجود قبل كده');
    return rows[0];
  }

  @Put(':id')
  @RequirePermissions(Permission.PricesManage)
  async edit(@Param('id', ParseUUIDPipe) id: string, @Body() d: CategoryEditDto) {
    try {
      await this.db.query(
        `UPDATE "service_categories" SET "name" = COALESCE($2, "name"),
         "nameEn" = CASE WHEN $3::text IS NULL THEN "nameEn" ELSE NULLIF(trim($3::text), '') END WHERE "id" = $1`,
        [id, d.name?.trim() ?? null, d.nameEn ?? null],
      );
    } catch {
      throw new BadRequestException('الاسم مستخدم في قسم تاني');
    }
    return { ok: true };
  }

  @Delete(':id')
  @RequirePermissions(Permission.PricesManage)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    try {
      await this.db.query('DELETE FROM "service_categories" WHERE "id" = $1', [id]);
    } catch {
      throw new BadRequestException('القسم مستخدم في خدمات أو قوائم، مينفعش يتحذف');
    }
    return { ok: true };
  }
}
