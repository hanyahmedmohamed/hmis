import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsIn, IsInt, IsNumber, IsString, IsUUID, Max, Min, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export const CATEGORIES = ['أشعة', 'تحاليل', 'خدمات', 'أدوية', 'مستلزمات', 'مناظير', 'كلى', 'عيادات', 'أتعاب أطباء', 'مستلزمات خارجي', 'عمليات', 'طوارئ وإسعاف', 'رعاية مركزة', 'علاج طبيعي', 'بنك دم', 'باثولوجي', 'باكدجات'];

export class ServicePriceDto {
  @IsString() @MinLength(2) name: string;
  @IsIn(CATEGORIES) category: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price: number;
}
export class PriceDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price: number;
}
export class PackageItemDto {
  @IsIn(CATEGORIES) category: string;
  @IsString() @MinLength(2) description: string;
  @IsInt() @Min(1) qty: number;
}
export class NameDto {
  @IsString() @MinLength(2) name: string;
}
export class CompanyDto {
  @IsString() @MinLength(2) name: string;
  @IsUUID() listId: string;
}
export class ListDto {
  @IsUUID() listId: string;
}
export class PctDto {
  @IsIn(CATEGORIES) category: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) pct: number;
}

@Controller('prices')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class PricesController {
  constructor(private db: DataSource) {}

  @Get()
  @RequirePermissions(Permission.PricesManage)
  async all(@Query('listId') listId?: string) {
    const [lists, drugs, items, pkgItems] = await Promise.all([
      this.db.query('SELECT * FROM "price_lists" ORDER BY "isDefault" DESC, "name"'),
      this.db.query('SELECT "id", "name", "salePrice" AS "price" FROM "drugs" ORDER BY "name"'),
      this.db.query('SELECT "id", "name", "salePrice" AS "price" FROM "inv_items" ORDER BY "name"'),
      this.db.query('SELECT * FROM "package_items" ORDER BY "category"'),
    ]);
    const current = listId ?? lists.find((l: { isDefault: boolean }) => l.isDefault)?.id;
    const services = await this.db.query(
      `SELECT s."id", s."name", s."category", COALESCE(lp."price", 0) AS "price", (lp."price" IS NOT NULL) AS "priced"
       FROM "price_list" s LEFT JOIN "list_prices" lp ON lp."serviceId" = s."id" AND lp."listId" = $1
       ORDER BY s."category", s."name"`,
      [current],
    );
    return { lists, current, services, drugs, items, pkgItems };
  }

  @Post('lists')
  @RequirePermissions(Permission.PricesManage)
  async addList(@Body() d: NameDto) {
    const rows = await this.db.query('INSERT INTO "price_lists" ("name") VALUES ($1) ON CONFLICT ("name") DO NOTHING RETURNING "id"', [d.name]);
    if (!rows.length) throw new BadRequestException('القايمة موجودة قبل كده');
    return rows[0];
  }

  @Post('lists/:id/copy')
  @RequirePermissions(Permission.PricesManage)
  async copy(@Param('id', ParseUUIDPipe) id: string, @Body() d: ListDto) {
    await this.db.query('INSERT INTO "list_prices" ("listId", "serviceId", "price") SELECT $1, "serviceId", "price" FROM "list_prices" WHERE "listId" = $2 ON CONFLICT DO NOTHING', [id, d.listId]);
    return { ok: true };
  }

  @Post('services')
  @RequirePermissions(Permission.PricesManage)
  async addService(@Body() d: ServicePriceDto, @Query('listId') listIdParam?: string) {
    const listId = listIdParam || (await this.db.query('SELECT "id" FROM "price_lists" WHERE "isDefault"'))[0]?.id;
    if (!listId) throw new BadRequestException('مفيش قايمة أساسية');
    await this.db.transaction(async (m) => {
      const [s] = await m.query(
        'INSERT INTO "price_list" ("name", "category", "price") VALUES ($1, $2, $3) ON CONFLICT ("name") DO UPDATE SET "category" = $2 RETURNING "id"',
        [d.name, d.category, d.price],
      );
      await m.query('INSERT INTO "list_prices" ("listId", "serviceId", "price") VALUES ($1, $2, $3) ON CONFLICT ("listId", "serviceId") DO UPDATE SET "price" = $3', [listId, s.id, d.price]);
    });
    return { ok: true };
  }

  @Put('services/:id')
  @RequirePermissions(Permission.PricesManage)
  async setService(@Param('id', ParseUUIDPipe) id: string, @Body() d: PriceDto, @Query('listId') listIdParam?: string) {
    const listId = listIdParam || (await this.db.query('SELECT "id" FROM "price_lists" WHERE "isDefault"'))[0]?.id;
    if (!listId) throw new BadRequestException('مفيش قايمة أساسية');
    await this.db.query('INSERT INTO "list_prices" ("listId", "serviceId", "price") VALUES ($1, $2, $3) ON CONFLICT ("listId", "serviceId") DO UPDATE SET "price" = $3', [listId, id, d.price]);
    return { ok: true };
  }

  @Delete('services/:id')
  @RequirePermissions(Permission.PricesManage)
  async removeService(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query('DELETE FROM "price_list" WHERE "id" = $1', [id]);
    return { ok: true };
  }

  @Post('packages/:id/items')
  @RequirePermissions(Permission.PricesManage)
  async addPackageItem(@Param('id', ParseUUIDPipe) id: string, @Body() d: PackageItemDto) {
    const [p] = await this.db.query('SELECT "category" FROM "price_list" WHERE "id" = $1', [id]);
    if (!p || p.category !== 'باكدجات') throw new BadRequestException('مش باكدج');
    await this.db.query('INSERT INTO "package_items" ("packageId", "category", "description", "qty") VALUES ($1, $2, $3, $4)', [id, d.category, d.description, d.qty]);
    return { ok: true };
  }

  @Delete('packages/items/:id')
  @RequirePermissions(Permission.PricesManage)
  async removePackageItem(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query('DELETE FROM "package_items" WHERE "id" = $1', [id]);
    return { ok: true };
  }

  @Put('drug/:id')
  @RequirePermissions(Permission.PricesManage)
  async setDrug(@Param('id', ParseUUIDPipe) id: string, @Body() d: PriceDto) {
    await this.db.query('UPDATE "drugs" SET "salePrice" = $2 WHERE "id" = $1', [id, d.price]);
    return { ok: true };
  }

  @Put('item/:id')
  @RequirePermissions(Permission.PricesManage)
  async setItem(@Param('id', ParseUUIDPipe) id: string, @Body() d: PriceDto) {
    await this.db.query('UPDATE "inv_items" SET "salePrice" = $2 WHERE "id" = $1', [id, d.price]);
    return { ok: true };
  }

  // ---------- الشركات ----------

  @Get('companies')
  @RequirePermissions(Permission.PricesManage)
  async companies() {
    const [companies, rules, special, fees, services] = await Promise.all([
      this.db.query('SELECT c.*, l."name" AS "listName" FROM "companies" c JOIN "price_lists" l ON l."id" = c."listId" ORDER BY c."name"'),
      this.db.query('SELECT * FROM "company_category_rules"'),
      this.db.query('SELECT p.*, s."name" AS "service" FROM "company_service_prices" p JOIN "price_list" s ON s."id" = p."serviceId"'),
      this.db.query('SELECT * FROM "category_fees"'),
      this.db.query('SELECT "id", "name" FROM "price_list" ORDER BY "name"'),
    ]);
    return { companies, rules, special, fees, services };
  }

  @Post('companies')
  @RequirePermissions(Permission.PricesManage)
  async addCompany(@Body() d: CompanyDto) {
    const rows = await this.db.query('INSERT INTO "companies" ("name", "listId") VALUES ($1, $2) ON CONFLICT ("name") DO UPDATE SET "listId" = $2 RETURNING "id"', [d.name, d.listId]);
    return rows[0];
  }

  @Put('companies/:id/discount')
  @RequirePermissions(Permission.PricesManage)
  async setDiscount(@Param('id', ParseUUIDPipe) id: string, @Body() d: PctDto) {
    await this.db.query('INSERT INTO "company_category_rules" ("companyId", "category", "discountPct") VALUES ($1, $2, $3) ON CONFLICT ("companyId", "category") DO UPDATE SET "discountPct" = $3', [id, d.category, d.pct]);
    return { ok: true };
  }

  @Put('companies/:id/fee')
  @RequirePermissions(Permission.PricesManage)
  async setCompanyFee(@Param('id', ParseUUIDPipe) id: string, @Body() d: PctDto) {
    await this.db.query('INSERT INTO "company_category_rules" ("companyId", "category", "discountPct", "feePct") VALUES ($1, $2, 0, $3) ON CONFLICT ("companyId", "category") DO UPDATE SET "feePct" = $3', [id, d.category, d.pct]);
    return { ok: true };
  }

  @Put('companies/:id/service/:serviceId')
  @RequirePermissions(Permission.PricesManage)
  async setSpecial(@Param('id', ParseUUIDPipe) id: string, @Param('serviceId', ParseUUIDPipe) serviceId: string, @Body() d: PriceDto) {
    await this.db.query('INSERT INTO "company_service_prices" ("companyId", "serviceId", "price") VALUES ($1, $2, $3) ON CONFLICT ("companyId", "serviceId") DO UPDATE SET "price" = $3', [id, serviceId, d.price]);
    return { ok: true };
  }

  @Delete('companies/:id/service/:serviceId')
  @RequirePermissions(Permission.PricesManage)
  async removeSpecial(@Param('id', ParseUUIDPipe) id: string, @Param('serviceId', ParseUUIDPipe) serviceId: string) {
    await this.db.query('DELETE FROM "company_service_prices" WHERE "companyId" = $1 AND "serviceId" = $2', [id, serviceId]);
    return { ok: true };
  }

  @Put('fees')
  @RequirePermissions(Permission.PricesManage)
  async setFee(@Body() d: PctDto) {
    await this.db.query('INSERT INTO "category_fees" ("category", "feePct") VALUES ($1, $2) ON CONFLICT ("category") DO UPDATE SET "feePct" = $2', [d.category, d.pct]);
    return { ok: true };
  }

  // السعر النهائي لخدمة: companyId اختياري
  @Get('quote')
  @RequirePermissions(Permission.PricesManage)
  async quote(@Query('serviceId', new ParseUUIDPipe()) serviceId: string, @Query('companyId', new ParseUUIDPipe({ optional: true })) companyId?: string) {
    return this.finalPrice(serviceId, companyId);
  }

  async finalPrice(serviceId: string, companyId?: string) {
    const [svc] = await this.db.query('SELECT "category" FROM "price_list" WHERE "id" = $1', [serviceId]);
    if (!svc) throw new BadRequestException('الخدمة مش موجودة');
    if (companyId) {
      const [sp] = await this.db.query('SELECT "price" FROM "company_service_prices" WHERE "companyId" = $1 AND "serviceId" = $2', [companyId, serviceId]);
      if (sp) return { price: Number(sp.price), source: 'special' };
    }
    const [base] = await this.db.query(
      `SELECT lp."price" FROM "list_prices" lp
       WHERE lp."serviceId" = $2 AND lp."listId" = COALESCE((SELECT "listId" FROM "companies" WHERE "id" = $1::uuid), (SELECT "id" FROM "price_lists" WHERE "isDefault"))`,
      [companyId ?? null, serviceId],
    );
    if (!base) throw new BadRequestException('الخدمة مش مسعّرة في القايمة دي');
    const [rule] = companyId ? await this.db.query('SELECT "discountPct", "feePct" FROM "company_category_rules" WHERE "companyId" = $1 AND "category" = $2', [companyId, svc.category]) : [];
    const [globalFee] = await this.db.query('SELECT "feePct" FROM "category_fees" WHERE "category" = $1', [svc.category]);
    const fee = companyId ? rule : globalFee;
    const cents = Math.round(Number(base.price) * 100);
    const discounted = Math.round(cents * (1 - Number(rule?.discountPct ?? 0) / 100));
    const final = Math.round(discounted * (1 + Number(fee?.feePct ?? 0) / 100));
    return { price: final / 100, source: 'calculated' };
  }
}


