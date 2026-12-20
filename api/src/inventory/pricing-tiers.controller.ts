import { BadRequestException, Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsNumber, IsOptional, Max, Min, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export class TierDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) fromCost: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) toCost?: number | null;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1000) pct: number;
  @IsIn(['markup', 'percent']) kind: 'markup' | 'percent';
}
export class TiersDto {
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => TierDto) tiers: TierDto[];
}

@Controller('pricing-tiers')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class PricingTiersController {
  constructor(private db: DataSource) {}

  @Get()
  @RequirePermissions(Permission.AccountsManage, Permission.InventoryManage)
  list() {
    return this.db.query('SELECT "fromCost", "toCost", "pct", "kind" FROM "pricing_tiers" ORDER BY "fromCost"');
  }

  // بيستبدل كل الشرائح
  @Put()
  @RequirePermissions(Permission.AccountsManage)
  async save(@Body() d: TiersDto) {
    const t = [...d.tiers].sort((a, b) => a.fromCost - b.fromCost);
    for (let i = 0; i < t.length; i++) {
      const to = t[i].toCost ?? null;
      if (to === null && i < t.length - 1) throw new BadRequestException('الشريحة المفتوحة (من غير حد أعلى) لازم تبقى الأخيرة');
      if (to !== null && to <= t[i].fromCost) throw new BadRequestException('حد الشريحة الأعلى لازم يكون أكبر من الأدنى');
      if (i > 0 && t[i - 1].toCost !== null && t[i - 1].toCost! > t[i].fromCost) throw new BadRequestException('في شرائح متداخلة');
    }
    await this.db.transaction(async (m) => {
      await m.query('DELETE FROM "pricing_tiers"');
      for (const x of t) await m.query('INSERT INTO "pricing_tiers" ("fromCost", "toCost", "pct", "kind") VALUES ($1, $2, $3, $4)', [x.fromCost, x.toCost ?? null, x.pct, x.kind]);
    });
    return { ok: true };
  }
}