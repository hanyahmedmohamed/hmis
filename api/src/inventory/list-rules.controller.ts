import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, Min, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export class RuleDto {
  @IsString() category: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(-99.99) @Max(1000) basePct?: number | null;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) feePct: number;
  @IsOptional() @IsUUID() feeServiceId?: string | null;
}
export class PriceRow {
  @Matches(/^[A-Za-z0-9\-_.]{1,30}$/) code: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price: number;
}
export class PricesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => PriceRow) rows: PriceRow[];
}

@Controller('list-rules')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class ListRulesController {
  constructor(private db: DataSource) {}

  @Get(':listId')
  @RequirePermissions(Permission.PricesManage)
  rules(@Param('listId', ParseUUIDPipe) listId: string) {
    return this.db.query('SELECT "category", "basePct", "feePct", "feeServiceId" FROM "list_category_rules" WHERE "listId" = $1', [listId]);
  }

  @Put(':listId')
  @RequirePermissions(Permission.PricesManage)
  async setRule(@Param('listId', ParseUUIDPipe) listId: string, @Body() d: RuleDto) {
    await this.db.query(
      `INSERT INTO "list_category_rules" ("listId", "category", "basePct", "feePct", "feeServiceId") VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT ("listId", "category") DO UPDATE SET "basePct" = $3, "feePct" = $4, "feeServiceId" = $5`,
      [listId, d.category, d.basePct ?? null, d.feePct, d.feeServiceId ?? null],
    );
    return { ok: true };
  }

  // تسعير بالكود: الخدمات لازم تكون موجودة في الدليل
  @Post(':listId/prices')
  @RequirePermissions(Permission.PricesManage)
  async prices(@Param('listId', ParseUUIDPipe) listId: string, @Body() d: PricesDto) {
    const ids: string[] = [];
    const missing: string[] = [];
    for (const r of d.rows) {
      const [s] = await this.db.query('SELECT "id" FROM "price_list" WHERE upper("code") = upper($1)', [r.code]);
      if (s) ids.push(s.id); else missing.push(r.code);
    }
    if (missing.length) throw new BadRequestException('أكواد مش موجودة في الدليل: ' + missing.join('، '));
    await this.db.transaction(async (m) => {
      for (let i = 0; i < d.rows.length; i++) {
        await m.query('INSERT INTO "list_prices" ("listId", "serviceId", "price") VALUES ($1, $2, $3) ON CONFLICT ("listId", "serviceId") DO UPDATE SET "price" = $3', [listId, ids[i], d.rows[i].price]);
      }
    });
    return { count: d.rows.length };
  }
}
