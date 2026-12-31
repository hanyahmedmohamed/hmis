import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { plainToInstance } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Min, MinLength, validate } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';
import { StockService } from './stock.service';

export class NewItemDto {
  @Matches(/^[A-Za-z0-9\-_.]{1,30}$/, { message: 'الكود مطلوب، حروف إنجليزي وأرقام بس' }) code: string;
  @IsString() @MinLength(2, { message: 'الاسم الإنجليزي مطلوب' }) nameEn: string;
  @IsString() @MinLength(2, { message: 'الاسم العربي مطلوب' }) name: string;
  @IsString() @MinLength(1, { message: 'الوحدة الصغرى مطلوبة' }) unit: string;
  @IsString() @MinLength(1, { message: 'الوحدة الكبرى مطلوبة' }) bigUnit: string;
  @IsInt() @Min(1) conversionFactor: number;
  @IsString() @MinLength(1, { message: 'التصنيف المالي مطلوب' }) financialCategory: string;
  @IsUUID('all', { message: 'التصنيف مطلوب' }) categoryId: string;
  @IsIn(['drug', 'supply', 'other'], { message: 'النوع مطلوب' }) itemType: string;
  @IsBoolean() hasExpiry: boolean;
  @IsBoolean() isStock: boolean;
  @IsBoolean() isPrescription: boolean;
  @IsBoolean() isActive: boolean;
  @IsOptional() @IsBoolean() excluded?: boolean;
  @IsOptional() @IsBoolean() printBarcode?: boolean;
  @IsOptional() @IsInt() @Min(0) barcodeCopies?: number;
  @IsOptional() @IsInt() @Min(0) minQty?: number;
  @IsOptional() @IsString() barcode?: string;
  @IsOptional() @IsString() pricingCategory?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() manufacturer?: string;
  @IsOptional() @IsUUID() supplierId?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() sideEffects?: string;
}
const COLS = ['code', 'nameEn', 'name', 'unit', 'bigUnit', 'conversionFactor', 'financialCategory', 'categoryId', 'itemType', 'hasExpiry', 'isStock',
  'isPrescription', 'isActive', 'excluded', 'printBarcode', 'barcodeCopies', 'minQty', 'barcode', 'pricingCategory', 'description', 'manufacturer',
  'supplierId', 'notes', 'sideEffects'] as const;
const values = (d: NewItemDto) => {
  const v: Record<string, unknown> = {
    ...d, code: d.code.toUpperCase(), name: d.name.trim(), nameEn: d.nameEn.trim(), barcode: d.barcode?.trim() || null,
    excluded: d.excluded ?? false, printBarcode: d.printBarcode ?? false, barcodeCopies: d.barcodeCopies ?? 0, minQty: d.minQty ?? 0,
  };
  return COLS.map((c) => v[c] ?? null);
};
// أي قيمة جديدة (من الشاشة أو الإكسل) بتتضاف للقوائم، والمورد بيتربط بالصنف
const register = async (m: EntityManager, itemId: string, d: NewItemDto) => {
  const found = [['pricing', d.pricingCategory], ['unit', d.unit], ['unit', d.bigUnit], ['manufacturer', d.manufacturer]];
  for (const [kind, name] of found) {
    if (name?.trim()) await m.query('INSERT INTO "inv_lookups" ("kind", "name") VALUES ($1, $2) ON CONFLICT DO NOTHING', [kind, name]);
  }
  if (d.supplierId) await m.query('INSERT INTO "inv_item_suppliers" ("itemId", "supplierId") VALUES ($1, $2) ON CONFLICT DO NOTHING', [itemId, d.supplierId]);
};
const saveError = (e: unknown) =>
  (e as { code?: string; driverError?: { code?: string } }).driverError?.code === '23505' || (e as { code?: string }).code === '23505'
    ? new BadRequestException('الاسم أو الكود أو الباركود مستخدم في صنف تاني')
    : e;
export class ImportDto {
  @IsArray() @ArrayMaxSize(100) rows: Record<string, unknown>[];
}
export class CatDto {
  @IsString() @MinLength(2) name: string;
  @IsOptional() @IsUUID() parentId?: string;
}
export class AddStockDto {
  @IsUUID() storeId: string;
  @IsUUID() itemId: string;
  @IsInt() @Min(1) qty: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitCost: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) salePrice?: number;
  @IsOptional() @IsString() batchNumber?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) expiryDate?: string;
}
type U = { user: { email: string; role: string } };

@Controller('items')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class ItemsController {
  constructor(private db: DataSource, private stock: StockService) {}

  @Get()
  @RequirePermissions(Permission.InventoryManage)
  list(@Query('all') all?: string) {
    return this.db.query(
      `SELECT i.*, c."name" AS "category"
       FROM "inv_items" i LEFT JOIN "inv_categories" c ON c."id" = i."categoryId" WHERE i."isActive" OR $1::boolean ORDER BY i."name"`,
      [all === '1'],
    );
  }

  @Get('form-options')
  @RequirePermissions(Permission.InventoryManage)
  async formOptions() {
    const [lookups, suppliers] = await Promise.all([
      this.db.query('SELECT "kind", "name" FROM "inv_lookups" ORDER BY "name"'),
      this.db.query('SELECT "id", "name" FROM "inv_suppliers" ORDER BY "name"'),
    ]);
    const of = (kind: string): string[] => lookups.filter((x: { kind: string }) => x.kind === kind).map((x: { name: string }) => x.name);
    return { financial: of('financial'), pricing: of('pricing'), units: of('unit'), manufacturers: of('manufacturer'), suppliers };
  }

  @Get('categories')
  @RequirePermissions(Permission.InventoryManage)
  categories() {
    return this.db.query('SELECT "id", "name", "parentId" FROM "inv_categories" ORDER BY "name"');
  }

  @Post('categories')
  @RequirePermissions(Permission.InventoryManage)
  async addCategory(@Body() d: CatDto) {
    const rows = await this.db.query('INSERT INTO "inv_categories" ("name", "parentId") VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING "id"', [d.name.trim(), d.parentId ?? null]);
    if (!rows.length) throw new BadRequestException('التصنيف موجود قبل كده');
    return rows[0];
  }

  @Post()
  @RequirePermissions(Permission.InventoryManage)
  async create(@Body() d: NewItemDto) {
    try {
      return await this.db.transaction(async (m) => {
        const [row] = await m.query(
          `INSERT INTO "inv_items" (${COLS.map((c) => `"${c}"`).join(', ')}) VALUES (${COLS.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING "id"`,
          values(d),
        );
        await register(m, row.id, d);
        // الدواء لازم يتسجل كمان في الأدوية عشان يظهر في الصيدلية والروشتات
        if (d.itemType === 'drug') {
          const [drug] = await m.query('INSERT INTO "drugs" ("name", "unit", "reorderLevel") VALUES ($1, $2, $3) RETURNING "id"', [d.nameEn.trim(), d.unit, d.minQty ?? 0]);
          await m.query('UPDATE "inv_items" SET "drugId" = $2 WHERE "id" = $1', [row.id, drug.id]);
        }
        return row;
      });
    } catch (e) {
      throw saveError(e);
    }
  }

  // استيراد من إكسل: كل صف لوحده، فالصف الغلط ميوقفش الباقي
  @Post('import')
  @RequirePermissions(Permission.InventoryManage)
  async import(@Body() body: ImportDto) {
    const byName = async (table: 'inv_categories' | 'inv_suppliers') =>
      new Map<string, string>((await this.db.query(`SELECT "id", "name" FROM "${table}"`)).map((x: { id: string; name: string }) => [x.name.trim(), x.id]));
    const [cats, suppliers, { financial }] = await Promise.all([byName('inv_categories'), byName('inv_suppliers'), this.formOptions()]);
    const results: (string | null)[] = []; // null = اتضاف
    for (const { category, supplier, ...row } of body.rows) {
      const errors: string[] = [];
      const categoryId = cats.get(String(category ?? '').trim());
      const supplierId = supplier ? suppliers.get(String(supplier).trim()) : undefined;
      if (category && !categoryId) errors.push(`التصنيف "${category}" مش موجود`);
      if (supplier && !supplierId) errors.push(`المورد "${supplier}" مش موجود`);
      if (row.financialCategory && !financial.includes(row.financialCategory as string)) errors.push(`التصنيف المالي "${row.financialCategory}" مش موجود`);
      const dto = plainToInstance(NewItemDto, { ...row, categoryId, supplierId });
      for (const e of await validate(dto)) {
        if (e.property === 'categoryId' && category) continue;
        errors.push(Object.values(e.constraints ?? {})[0] ?? e.property);
      }
      if (!errors.length) {
        try {
          await this.create(dto);
        } catch (e) {
          errors.push(e instanceof BadRequestException ? e.message : 'تعذر حفظ الصف');
        }
      }
      results.push(errors.length ? errors.join(' - ') : null);
    }
    return { results };
  }

  @Put(':id')
  @RequirePermissions(Permission.InventoryManage)
  async edit(@Param('id', ParseUUIDPipe) id: string, @Body() d: NewItemDto) {
    try {
      await this.db.transaction(async (m) => {
        const [old] = await m.query('SELECT "drugId" FROM "inv_items" WHERE "id" = $1 FOR UPDATE', [id]);
        if (!old) throw new BadRequestException('الصنف مش موجود');
        if (old.drugId && d.itemType !== 'drug') throw new BadRequestException('مينفعش تغير نوع دواء مربوط بالصيدلية');
        await m.query(`UPDATE "inv_items" SET ${COLS.map((c, i) => `"${c}" = $${i + 2}`).join(', ')} WHERE "id" = $1`, [id, ...values(d)]);
        await register(m, id, d);
        const drug = [d.nameEn.trim(), d.unit, d.minQty ?? 0];
        if (old.drugId) await m.query('UPDATE "drugs" SET "name" = $2, "unit" = $3, "reorderLevel" = $4 WHERE "id" = $1', [old.drugId, ...drug]);
        else if (d.itemType === 'drug') {
          const [made] = await m.query('INSERT INTO "drugs" ("name", "unit", "reorderLevel") VALUES ($1, $2, $3) RETURNING "id"', drug);
          await m.query('UPDATE "inv_items" SET "drugId" = $2 WHERE "id" = $1', [id, made.id]);
          await m.query('UPDATE "drugs" SET "salePrice" = (SELECT "salePrice" FROM "inv_items" WHERE "id" = $2) WHERE "id" = $1', [made.id, id]);
        }
      });
    } catch (e) {
      throw saveError(e);
    }
    return { ok: true };
  }

  // إضافة رصيد لمخزن (رصيد افتتاحي أو استلام يدوي) — بصلاحية "receive" على المخزن
  @Post('add-stock')
  async addStock(@Body() d: AddStockDto, @Req() req: U) {
    if (true as boolean) throw new BadRequestException('إضافة الرصيد من شاشة إذن الإضافة الخارجي بس');
    await this.stock.assertAccess(req.user, d.storeId, 'receive');
    await this.db.transaction(async (m) => {
      await this.stock.move(m, {
        storeId: d.storeId, itemId: d.itemId, qty: d.qty, type: 'receipt', unitCost: d.unitCost,
        batchNumber: d.batchNumber, expiryDate: d.expiryDate ?? null, note: 'إضافة يدوية', byUser: req.user.email,
      });
      // سعر البيع اليدوي للأدوية بس، المستلزم من الشرائح
      if (d.salePrice) {
        await m.query(`UPDATE "inv_items" SET "salePrice" = $2 WHERE "id" = $1 AND ("drugId" IS NOT NULL OR "itemType" = 'drug')`, [d.itemId, d.salePrice]);
        await m.query('UPDATE "drugs" SET "salePrice" = $2 WHERE "id" = (SELECT "drugId" FROM "inv_items" WHERE "id" = $1)', [d.itemId, d.salePrice]);
      }
      await this.stock.assertPriced(m, d.itemId);
    });
    return { ok: true };
  }
}