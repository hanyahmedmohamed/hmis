import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsIn, IsInt, IsNumber, IsString, Min, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export const CATEGORIES = ['أشعة', 'تحاليل', 'خدمات', 'أدوية', 'مستلزمات', 'مناظير', 'كلى', 'عيادات', 'أتعاب أطباء', 'مستلزمات خارجي', 'عمليات', 'طوارئ وإسعاف', 'رعاية مركزة', 'علاج طبيعي', 'بنك دم', 'باثولوجي', 'باكدجات'];

export class PackageItemDto {
  @IsIn(CATEGORIES) category: string;
  @IsString() @MinLength(2) description: string;
  @IsInt() @Min(1) qty: number;
}

export class ServicePriceDto {
  @IsString() @MinLength(2) name: string;
  @IsIn(CATEGORIES) category: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price: number;
}
export class PriceDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price: number;
}

@Controller('prices')
@UseGuards(AuthGuard('jwt'))
export class PricesController {
  constructor(private db: DataSource) {}

  @Get()
  async all() {
    const [services, drugs, items, pkgItems] = await Promise.all([
      this.db.query('SELECT * FROM "price_list" ORDER BY "category", "name"'),
      this.db.query('SELECT "id", "name", "salePrice" AS "price" FROM "drugs" ORDER BY "name"'),
      this.db.query('SELECT "id", "name", "salePrice" AS "price" FROM "inv_items" ORDER BY "name"'),
    ]);
    return { services, drugs, items, pkgItems };
  }

  @Post('services')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permission.PricesManage)
  async addService(@Body() d: ServicePriceDto) {
    await this.db.query(
      'INSERT INTO "price_list" ("name", "category", "price") VALUES ($1, $2, $3) ON CONFLICT ("name") DO UPDATE SET "category" = $2, "price" = $3',
      [d.name, d.category, d.price],
    );
    return { ok: true };
  }

  @Put('services/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permission.PricesManage)
  async setService(@Param('id', ParseUUIDPipe) id: string, @Body() d: PriceDto) {
    await this.db.query('UPDATE "price_list" SET "price" = $2 WHERE "id" = $1', [id, d.price]);
    return { ok: true };
  }

  @Delete('services/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permission.PricesManage)
  async removeService(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query('DELETE FROM "price_list" WHERE "id" = $1', [id]);
    return { ok: true };
  }

  @Post('packages/:id/items')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permission.PricesManage)
  async addPackageItem(@Param('id', ParseUUIDPipe) id: string, @Body() d: PackageItemDto) {
    const [p] = await this.db.query('SELECT "category" FROM "price_list" WHERE "id" = $1', [id]);
    if (!p || p.category !== 'باكدجات') throw new BadRequestException('مش باكدج');
    await this.db.query('INSERT INTO "package_items" ("packageId", "category", "description", "qty") VALUES ($1, $2, $3, $4)', [id, d.category, d.description, d.qty]);
    return { ok: true };
  }

  @Delete('packages/items/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permission.PricesManage)
  async removePackageItem(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query('DELETE FROM "package_items" WHERE "id" = $1', [id]);
    return { ok: true };
  }

  @Put('drug/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permission.PricesManage)
  async setDrug(@Param('id', ParseUUIDPipe) id: string, @Body() d: PriceDto) {
    await this.db.query('UPDATE "drugs" SET "salePrice" = $2 WHERE "id" = $1', [id, d.price]);
    return { ok: true };
  }

  @Put('item/:id')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permission.PricesManage)
  async setItem(@Param('id', ParseUUIDPipe) id: string, @Body() d: PriceDto) {
    await this.db.query('UPDATE "inv_items" SET "salePrice" = $2 WHERE "id" = $1', [id, d.price]);
    return { ok: true };
  }
}

