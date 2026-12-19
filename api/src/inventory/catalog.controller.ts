import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsNumber, IsOptional, IsString, Matches, Min, MinLength, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

const CODE = /^[A-Za-z0-9\-_.]{1,30}$/;

export class CatalogDto {
  @Matches(CODE, { message: 'الكود حروف إنجليزي وأرقام بس' }) code: string;
  @IsString() @MinLength(2) name: string;
  @IsOptional() @IsString() nameEn?: string;
  @IsString() category: string;
}
export class CatalogEditDto {
  @IsOptional() @Matches(CODE, { message: 'الكود حروف إنجليزي وأرقام بس' }) code?: string;
  @IsOptional() @IsString() @MinLength(2) name?: string;
  @IsOptional() @IsString() nameEn?: string;
  @IsOptional() @IsString() category?: string;
}
export class ImportRow {
  @Matches(CODE) code: string;
  @IsString() @MinLength(2) name: string;
  @IsOptional() @IsString() nameEn?: string;
}
export class ImportDto {
  @IsString() category: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => ImportRow) rows: ImportRow[];
}
export class PriceDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price: number;
}
export class BulkRow extends ImportRow {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price: number;
}
export class BulkDto {
  @IsString() category: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => BulkRow) rows: BulkRow[];
}

@Controller('catalog')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class CatalogController {
  constructor(private db: DataSource) {}

  // ===== الخدمات لوحدها =====
  @Get()
  @RequirePermissions(Permission.PricesManage)
  all() {
    return this.db.query('SELECT "id", "code", "name", "nameEn", "category" FROM "price_list" ORDER BY "category", "code"');
  }

  @Post()
  @RequirePermissions(Permission.PricesManage)
  async create(@Body() d: CatalogDto) {
    let rows: { id: string }[];
    try {
      rows = await this.db.query(
        'INSERT INTO "price_list" ("code", "name", "nameEn", "category", "price") VALUES ($1, $2, $3::varchar, $4, 0) ON CONFLICT DO NOTHING RETURNING "id"',
        [d.code.toUpperCase(), d.name.trim(), d.nameEn?.trim() || null, d.category],
      );
    } catch {
      throw new BadRequestException('القسم مش موجود');
    }
    if (!rows.length) throw new BadRequestException('الكود أو الاسم موجود قبل كده');
    return rows[0];
  }

  @Post('import')
  @RequirePermissions(Permission.PricesManage)
  async importServices(@Body() d: ImportDto) {
    await this.db.transaction(async (m) => {
      for (const r of d.rows) {
        await m.query(
          `INSERT INTO "price_list" ("code", "name", "nameEn", "category", "price") VALUES ($1, $2, $3::varchar, $4, 0)
           ON CONFLICT (upper("code")) DO UPDATE SET "name" = $2, "nameEn" = COALESCE($3::varchar, "price_list"."nameEn"), "category" = $4`,
          [r.code.toUpperCase(), r.name.trim(), r.nameEn?.trim() || null, d.category],
        ).catch(() => { throw new BadRequestException(`السطر ${r.code}: الاسم مكرر في كود تاني أو القسم مش موجود`); });
      }
    });
    return { count: d.rows.length };
  }

  @Put(':id')
  @RequirePermissions(Permission.PricesManage)
  async edit(@Param('id', ParseUUIDPipe) id: string, @Body() d: CatalogEditDto) {
    try {
      await this.db.query(
        `UPDATE "price_list" SET "code" = COALESCE($2, "code"), "name" = COALESCE($3, "name"), "category" = COALESCE($4, "category"),
         "nameEn" = CASE WHEN $5::text IS NULL THEN "nameEn" ELSE NULLIF(trim($5::text), '') END WHERE "id" = $1`,
        [id, d.code?.toUpperCase() ?? null, d.name?.trim() ?? null, d.category ?? null, d.nameEn ?? null],
      );
    } catch {
      throw new BadRequestException('الكود أو الاسم مستخدم في خدمة تانية، أو القسم مش موجود');
    }
    return { ok: true };
  }

  @Delete(':id')
  @RequirePermissions(Permission.PricesManage)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query('DELETE FROM "price_list" WHERE "id" = $1', [id]);
    return { ok: true };
  }

  // ===== الربط من ناحية قايمة الأسعار =====
  @Get('list/:listId')
  @RequirePermissions(Permission.PricesManage)
  listServices(@Param('listId', ParseUUIDPipe) listId: string) {
    return this.db.query(
      `SELECT s."id", s."code", s."name", s."nameEn", s."category", lp."price"
       FROM "list_prices" lp JOIN "price_list" s ON s."id" = lp."serviceId"
       WHERE lp."listId" = $1 ORDER BY s."category", s."code"`,
      [listId],
    );
  }

  @Put('list/:listId/:serviceId')
  @RequirePermissions(Permission.PricesManage)
  async setPrice(@Param('listId', ParseUUIDPipe) listId: string, @Param('serviceId', ParseUUIDPipe) serviceId: string, @Body() d: PriceDto) {
    await this.db.query(
      'INSERT INTO "list_prices" ("listId", "serviceId", "price") VALUES ($1, $2, $3) ON CONFLICT ("listId", "serviceId") DO UPDATE SET "price" = $3',
      [listId, serviceId, d.price],
    );
    return { ok: true };
  }

  @Delete('list/:listId/:serviceId')
  @RequirePermissions(Permission.PricesManage)
  async unlink(@Param('listId', ParseUUIDPipe) listId: string, @Param('serviceId', ParseUUIDPipe) serviceId: string) {
    await this.db.query('DELETE FROM "list_prices" WHERE "serviceId" = $1 AND "listId" = $2', [serviceId, listId]);
    return { ok: true };
  }

  @Post('list/:listId/bulk')
  @RequirePermissions(Permission.PricesManage)
  async bulk(@Param('listId', ParseUUIDPipe) listId: string, @Body() d: BulkDto) {
    await this.db.transaction(async (m) => {
      for (const r of d.rows) {
        const [s] = await m.query(
          `INSERT INTO "price_list" ("code", "name", "nameEn", "category", "price") VALUES ($1, $2, $3::varchar, $4, 0)
           ON CONFLICT (upper("code")) DO UPDATE SET "name" = $2, "nameEn" = COALESCE($3::varchar, "price_list"."nameEn"), "category" = $4 RETURNING "id"`,
          [r.code.toUpperCase(), r.name.trim(), r.nameEn?.trim() || null, d.category],
        ).catch(() => { throw new BadRequestException(`السطر ${r.code}: الاسم مكرر في كود تاني أو القسم مش موجود`); });
        await m.query('INSERT INTO "list_prices" ("listId", "serviceId", "price") VALUES ($1, $2, $3) ON CONFLICT ("listId", "serviceId") DO UPDATE SET "price" = $3', [listId, s.id, r.price]);
      }
    });
    return { count: d.rows.length };
  }
}
