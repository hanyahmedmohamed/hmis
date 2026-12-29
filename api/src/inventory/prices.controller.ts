import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';
import { effectivePrices } from './list-pricing';

export const CATEGORIES = ['أشعة', 'تحاليل', 'خدمات', 'أدوية', 'مستلزمات', 'مناظير', 'كلى', 'عيادات', 'أتعاب أطباء', 'مستلزمات خارجي', 'عمليات', 'طوارئ وإسعاف', 'رعاية مركزة', 'علاج طبيعي', 'بنك دم', 'باثولوجي', 'باكدجات'];

export class ServicePriceDto {
  @IsString() @MinLength(2) name: string;
  @IsString() category: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price: number;
}
export class PriceDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price: number;
}
export class PackageItemDto {
  @IsUUID() serviceId: string;
  @IsInt() @Min(1) @Max(1000) qty: number;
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
  @IsString() category: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) pct: number;
}
// نسبة قسم للشركة: null = مش مكتوبة (الخصم ياخد العام، والنسبة تاخد نسبة القايمة)
export class OptPctDto {
  @IsString() category: string;
  @ValidateIf((o: OptPctDto) => o.pct !== null)
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) pct: number | null;
}
export class GeneralPctDto {
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) pct: number;
}
export class ClinicFeeDto {
  @IsUUID() visitTypeId: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price: number;
}
export class BasketItemDto {
  @IsUUID() serviceId: string;
  @IsInt() @Min(1) @Max(10000) qty: number;
}
export class BasketDto {
  @IsOptional() @IsUUID() companyId?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => BasketItemDto) items: BasketItemDto[];
}

interface QuoteLine {
  serviceId: string;
  category: string;
  qty: number;
  unitPrice: number;
  source: 'special' | 'calculated';
  listPrice: number | null;
  discountPct: number;
}
interface FeeLine {
  category: string;
  serviceId: string | null;
  pct: number;
  base: number;
  amount: number;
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
    const [s] = await this.db.query('SELECT "name", "category" FROM "price_list" WHERE "id" = $1', [d.serviceId]);
    if (!s) throw new BadRequestException('الخدمة مش موجودة');
    if (['باكدجات', 'أدوية', 'مستلزمات'].includes(s.category)) throw new BadRequestException('اختار خدمة، مش باكدج أو دوا أو مستلزم');
    await this.db.query('INSERT INTO "package_items" ("packageId", "serviceId", "category", "description", "qty") VALUES ($1, $2, $3, $4, $5)', [id, d.serviceId, s.category, s.name, d.qty]);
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
    await this.db.query('UPDATE "inv_items" SET "salePrice" = $2 WHERE "drugId" = $1', [id, d.price]);
    return { ok: true };
  }

  @Put('item/:id')
  @RequirePermissions(Permission.PricesManage)
  async setItem(@Param('id', ParseUUIDPipe) id: string, @Body() d: PriceDto) {
    await this.db.query('UPDATE "inv_items" SET "salePrice" = $2 WHERE "id" = $1', [id, d.price]);
    await this.db.query('UPDATE "drugs" SET "salePrice" = $2 WHERE "id" = (SELECT "drugId" FROM "inv_items" WHERE "id" = $1)', [id, d.price]);
    return { ok: true };
  }

  // ---------- أسعار العيادات ----------

  @Get('clinic-fees')
  @RequirePermissions(Permission.PricesManage)
  clinicFees() {
    return this.db.query(`SELECT cs."serviceId", cs."visitTypeId", c."name" AS "clinic", t."name" AS "type"
      FROM "clinic_services" cs JOIN "clinics" c ON c."id" = cs."clinicId" JOIN "visit_types" t ON t."id" = cs."visitTypeId"
      WHERE cs."isActive" AND c."isActive" AND t."isActive" ORDER BY c."name"`);
  }

  // نفس السعر لنوع الكشف ده على كل العيادات الشغالة في القايمة دي
  @Put('clinic-fees/:listId')
  @RequirePermissions(Permission.PricesManage)
  async setClinicFees(@Param('listId', ParseUUIDPipe) listId: string, @Body() d: ClinicFeeDto) {
    const rows = await this.db.query(
      `INSERT INTO "list_prices" ("listId", "serviceId", "price")
       SELECT $1, cs."serviceId", $3 FROM "clinic_services" cs JOIN "clinics" c ON c."id" = cs."clinicId"
       WHERE cs."visitTypeId" = $2 AND cs."isActive" AND c."isActive"
       ON CONFLICT ("listId", "serviceId") DO UPDATE SET "price" = $3 RETURNING "serviceId"`,
      [listId, d.visitTypeId, d.price],
    );
    return { count: rows.length };
  }

  // ---------- الشركات ----------

  @Get('companies')
  @RequirePermissions(Permission.PricesManage)
  async companies() {
    const [companies, rules, special, fees, services, listRules] = await Promise.all([
      this.db.query('SELECT c.*, l."name" AS "listName" FROM "companies" c JOIN "price_lists" l ON l."id" = c."listId" ORDER BY c."name"'),
      this.db.query('SELECT * FROM "company_category_rules"'),
      this.db.query('SELECT p.*, s."name" AS "service" FROM "company_service_prices" p JOIN "price_list" s ON s."id" = p."serviceId"'),
      this.db.query('SELECT * FROM "category_fees"'),
      this.db.query('SELECT "id", "name" FROM "price_list" ORDER BY "name"'),
      this.db.query('SELECT "listId", "category", "feePct", "feeServiceId" FROM "list_category_rules"'),
    ]);
    return { companies, rules, special, fees, services, listRules };
  }

  @Post('companies')
  @RequirePermissions(Permission.PricesManage)
  async addCompany(@Body() d: CompanyDto) {
    const rows = await this.db.query('INSERT INTO "companies" ("name", "listId") VALUES ($1, $2) ON CONFLICT ("name") DO UPDATE SET "listId" = $2 RETURNING "id"', [d.name, d.listId]);
    return rows[0];
  }

  // الخصم العام على الشركة كلها (الأقسام اللي ليها خصم خاص بتاخد خصمها)
  @Put('companies/:id/general-discount')
  @RequirePermissions(Permission.PricesManage)
  async setGeneralDiscount(@Param('id', ParseUUIDPipe) id: string, @Body() d: GeneralPctDto) {
    await this.db.query('UPDATE "companies" SET "discountPct" = $2 WHERE "id" = $1', [id, d.pct]);
    return { ok: true };
  }

  @Put('companies/:id/discount')
  @RequirePermissions(Permission.PricesManage)
  async setDiscount(@Param('id', ParseUUIDPipe) id: string, @Body() d: OptPctDto) {
    await this.db.query('INSERT INTO "company_category_rules" ("companyId", "category", "discountPct") VALUES ($1, $2, $3) ON CONFLICT ("companyId", "category") DO UPDATE SET "discountPct" = $3', [id, d.category, d.pct]);
    return { ok: true };
  }

  @Put('companies/:id/fee')
  @RequirePermissions(Permission.PricesManage)
  async setCompanyFee(@Param('id', ParseUUIDPipe) id: string, @Body() d: OptPctDto) {
    await this.db.query('INSERT INTO "company_category_rules" ("companyId", "category", "discountPct", "feePct") VALUES ($1, $2, NULL, $3) ON CONFLICT ("companyId", "category") DO UPDATE SET "feePct" = $3', [id, d.category, d.pct]);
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

  // سلة خدمات: أسعار الخدمات + سطر الخدمة الطبية لكل قسم لوحده
  @Post('quote-basket')
  @RequirePermissions(Permission.PricesManage)
  async basket(@Body() d: BasketDto) {
    const { lines, feeLines } = await this.quoteBasket(d.items, d.companyId);
    const linesCents = lines.reduce((s, l) => s + l.qty * Math.round(l.unitPrice * 100), 0);
    const feeCents = feeLines.reduce((s, f) => s + Math.round(f.amount * 100), 0);
    return {
      lines: lines.map((l) => ({ ...l, total: (l.qty * Math.round(l.unitPrice * 100)) / 100 })),
      feeLines,
      total: (linesCents + feeCents) / 100,
    };
  }

  // سعر خدمة واحدة: السعر بعد الخصم (من غير نسبة الخدمة) + سطر الخدمة الطبية لو فيه
  async finalPrice(serviceId: string, companyId?: string) {
    const { lines, feeLines } = await this.quoteBasket([{ serviceId, qty: 1 }], companyId);
    const l = lines[0];
    return { price: l.unitPrice, source: l.source, listPrice: l.listPrice, discountPct: l.discountPct, fee: feeLines[0] ?? null };
  }

  /*
   ترتيب الحساب:
   1) السعر الفعلي للقايمة (بيمشي على سلسلة القوايم المبنية على بعض)
   2) سعر خاص للشركة لخدمة: هو النهائي من غير خصم ولا نسبة خدمة
   3) الخصم: خصم القسم للشركة لو مكتوب، وإلا الخصم العام للشركة
   4) نسبة الخدمة الطبية: نسبة القسم عند الشركة لو مكتوبة، وإلا نسبة قسم القايمة؛ تتحسب على مجموع القسم بعد الخصم
  */
  async quoteBasket(items: { serviceId: string; qty: number }[], companyId?: string, cashListId?: string) {
    const ids = [...new Set(items.map((i) => i.serviceId))];

    let listId: string;
    let generalDiscount = 0;
    if (companyId) {
      const [c] = await this.db.query('SELECT "listId", "discountPct" FROM "companies" WHERE "id" = $1', [companyId]);
      if (!c) throw new BadRequestException('الشركة مش موجودة');
      listId = c.listId;
      generalDiscount = Number(c.discountPct ?? 0);
    } else if (cashListId) {
      listId = cashListId;
    } else {
      const [d] = await this.db.query('SELECT "id" FROM "price_lists" WHERE "isDefault"');
      if (!d) throw new BadRequestException('مفيش قايمة أساسية');
      listId = d.id;
    }

    const svcs: { id: string; category: string }[] = await this.db.query('SELECT "id", "category" FROM "price_list" WHERE "id" = ANY($1::uuid[])', [ids]);
    const catOf = new Map(svcs.map((s) => [s.id, s.category]));
    if (ids.some((id) => !catOf.has(id))) throw new BadRequestException('الخدمة مش موجودة');

    const eff = await effectivePrices(this.db, listId);
    const listRules: { category: string; feePct: string; feeServiceId: string | null }[] = await this.db.query('SELECT "category", "feePct", "feeServiceId" FROM "list_category_rules" WHERE "listId" = $1', [listId]);
    const listRule = new Map(listRules.map((r) => [r.category, r]));

    const special = new Map<string, number>();
    const compRule = new Map<string, { discountPct: string | null; feePct: string | null }>();
    if (companyId) {
      const sp: { serviceId: string; price: string }[] = await this.db.query('SELECT "serviceId", "price" FROM "company_service_prices" WHERE "companyId" = $1 AND "serviceId" = ANY($2::uuid[])', [companyId, ids]);
      for (const r of sp) special.set(r.serviceId, Number(r.price));
      const cr: { category: string; discountPct: string | null; feePct: string | null }[] = await this.db.query('SELECT "category", "discountPct", "feePct" FROM "company_category_rules" WHERE "companyId" = $1', [companyId]);
      for (const r of cr) compRule.set(r.category, r);
    }

    const lines = items.map((it): QuoteLine => {
      const category = catOf.get(it.serviceId)!;
      const sp = special.get(it.serviceId);
      if (sp !== undefined) return { serviceId: it.serviceId, category, qty: it.qty, unitPrice: sp, source: 'special', listPrice: null, discountPct: 0 };
      const e = eff.get(it.serviceId);
      if (!e) throw new BadRequestException('الخدمة مش مسعّرة في القايمة دي');
      const catDiscount = compRule.get(category)?.discountPct;
      const discountPct = catDiscount != null ? Number(catDiscount) : generalDiscount;
      const netCents = Math.round((Math.round(e.price * 100) * (10000 - Math.round(discountPct * 100))) / 10000);
      return { serviceId: it.serviceId, category, qty: it.qty, unitPrice: netCents / 100, source: 'calculated', listPrice: e.price, discountPct };
    });

    // سطر الخدمة الطبية: على الخدمات المحسوبة بس (السعر الخاص نهائي)
    const baseByCat = new Map<string, number>();
    for (const l of lines) {
      if (l.source !== 'calculated') continue;
      baseByCat.set(l.category, (baseByCat.get(l.category) ?? 0) + l.qty * Math.round(l.unitPrice * 100));
    }
    const feeLines: FeeLine[] = [];
    for (const [category, cents] of baseByCat) {
      const own = compRule.get(category)?.feePct;
      const pct = own != null ? Number(own) : Number(listRule.get(category)?.feePct ?? 0);
      if (pct <= 0) continue;
      feeLines.push({ category, serviceId: listRule.get(category)?.feeServiceId ?? null, pct, base: cents / 100, amount: Math.round((cents * pct) / 100) / 100 });
    }
    return { lines, feeLines };
  }
}
