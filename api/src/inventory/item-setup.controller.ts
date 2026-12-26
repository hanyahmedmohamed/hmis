import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsInt, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export class NameDto {
  @IsString() @MinLength(1) @MaxLength(100) name: string;
}
export class SupplierItemDto {
  @IsUUID() itemId: string;
  @IsUUID() supplierId: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) purchasePrice?: number;
}
export class StoreItemDto {
  @IsUUID() storeId: string;
  @IsUUID() itemId: string;
  @IsInt() @Min(0) minQty: number;
  @IsOptional() @IsInt() @Min(0) maxQty?: number;
}
export class StoreFinancialDto {
  @IsUUID() storeId: string;
  @IsUUID() lookupId: string;
}

// الأعمدة في الأصناف اللي بتستخدم كل قايمة
const USED_IN: Record<string, string[]> = {
  financial: ['financialCategory'],
  pricing: ['pricingCategory'],
  unit: ['unit', 'bigUnit'],
  manufacturer: ['manufacturer'],
};
const columns = (kind: string) => {
  if (!Object.hasOwn(USED_IN, kind)) throw new BadRequestException('نوع غير معروف');
  return USED_IN[kind];
};
const cleanName = (d: NameDto) => {
  const name = d.name.trim();
  if (!name) throw new BadRequestException('اكتب الاسم');
  return name;
};

@Controller('item-setup')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
@RequirePermissions(Permission.InventoryManage)
export class ItemSetupController {
  constructor(private db: DataSource) {}

  // ===== القوائم: تصنيف مالي / فئة تسعير / وحدة / مُصنع =====
  @Get('lists/:kind')
  list(@Param('kind') kind: string) {
    const match = columns(kind).map((c) => `i."${c}" = l."name"`).join(' OR ');
    return this.db.query(
      `SELECT l."id", l."name", (SELECT count(*) FROM "inv_items" i WHERE ${match})::int AS "count"
       FROM "inv_lookups" l WHERE l."kind" = $1 ORDER BY l."name"`,
      [kind],
    );
  }

  @Post('lists/:kind')
  async add(@Param('kind') kind: string, @Body() d: NameDto) {
    columns(kind);
    const rows = await this.db.query('INSERT INTO "inv_lookups" ("kind", "name") VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING "id"', [kind, cleanName(d)]);
    if (!rows.length) throw new BadRequestException('الاسم موجود قبل كده');
    return { ok: true };
  }

  // تغيير الاسم بيتحدث على كل الأصناف المستخدمة له
  @Put('lists/:kind/:id')
  async rename(@Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string, @Body() d: NameDto) {
    const cols = columns(kind);
    const name = cleanName(d);
    await this.db.transaction(async (m) => {
      const [old] = await m.query('SELECT "name" FROM "inv_lookups" WHERE "id" = $1 AND "kind" = $2 FOR UPDATE', [id, kind]);
      if (!old) throw new BadRequestException('البند مش موجود');
      const [dup] = await m.query('SELECT 1 AS "x" FROM "inv_lookups" WHERE "kind" = $1 AND "name" = $2 AND "id" <> $3', [kind, name, id]);
      if (dup) throw new BadRequestException('الاسم موجود قبل كده');
      await m.query('UPDATE "inv_lookups" SET "name" = $2 WHERE "id" = $1', [id, name]);
      for (const c of cols) await m.query(`UPDATE "inv_items" SET "${c}" = $2 WHERE "${c}" = $1`, [old.name, name]);
      if (kind === 'unit') await m.query('UPDATE "drugs" SET "unit" = $2 WHERE "unit" = $1 AND "id" IN (SELECT "drugId" FROM "inv_items")', [old.name, name]);
    });
    return { ok: true };
  }

  @Post('lists/:kind/:id/delete')
  async remove(@Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string) {
    const match = columns(kind).map((c) => `i."${c}" = l."name"`).join(' OR ');
    const [used] = await this.db.query(
      `SELECT 1 AS "x" FROM "inv_lookups" l WHERE l."id" = $1 AND (EXISTS (SELECT 1 FROM "inv_items" i WHERE ${match})
       OR EXISTS (SELECT 1 FROM "store_financial_categories" f WHERE f."lookupId" = l."id"))`,
      [id],
    );
    if (used) throw new BadRequestException('البند مستخدم، مينفعش يتحذف');
    await this.db.query('DELETE FROM "inv_lookups" WHERE "id" = $1 AND "kind" = $2', [id, kind]);
    return { ok: true };
  }

  // ===== فئات الأصناف (نفس جدول التصنيفات الموجود) =====
  @Get('categories')
  categories() {
    return this.db.query(
      `SELECT c."id", c."name", (SELECT count(*) FROM "inv_items" i WHERE i."categoryId" = c."id")::int AS "count"
       FROM "inv_categories" c ORDER BY c."name"`,
    );
  }

  @Post('categories')
  async addCategory(@Body() d: NameDto) {
    const name = cleanName(d);
    await this.assertNewCategory(name);
    await this.db.query('INSERT INTO "inv_categories" ("name") VALUES ($1)', [name]);
    return { ok: true };
  }

  @Put('categories/:id')
  async renameCategory(@Param('id', ParseUUIDPipe) id: string, @Body() d: NameDto) {
    const name = cleanName(d);
    await this.assertNewCategory(name, id);
    await this.db.query('UPDATE "inv_categories" SET "name" = $2 WHERE "id" = $1', [id, name]);
    return { ok: true };
  }

  @Post('categories/:id/delete')
  async removeCategory(@Param('id', ParseUUIDPipe) id: string) {
    const [used] = await this.db.query(
      'SELECT 1 AS "x" FROM "inv_items" WHERE "categoryId" = $1 UNION ALL SELECT 1 FROM "inv_categories" WHERE "parentId" = $1 LIMIT 1',
      [id],
    );
    if (used) throw new BadRequestException('الفئة مستخدمة، مينفعش تتحذف');
    await this.db.query('DELETE FROM "inv_categories" WHERE "id" = $1', [id]);
    return { ok: true };
  }

  private async assertNewCategory(name: string, exceptId?: string) {
    const [dup] = await this.db.query('SELECT 1 AS "x" FROM "inv_categories" WHERE "name" = $1 AND "id" IS DISTINCT FROM $2::uuid', [name, exceptId ?? null]);
    if (dup) throw new BadRequestException('الفئة موجودة قبل كده');
  }

  // ===== الأصناف الموردة وأسعار الشراء (السعر للوحدة الصغرى) =====
  @Get(['supplier-items', 'purchase-prices'])
  async supplierItems() {
    const [rows, items, suppliers] = await Promise.all([
      this.db.query(
        `SELECT x."itemId", x."supplierId", x."purchasePrice", i."code", i."name" AS "item", i."unit", i."itemType", i."avgCost", s."name" AS "supplier",
           (SELECT gl."unitCost" FROM "goods_receipt_lines" gl JOIN "goods_receipts" g ON g."id" = gl."receiptId" JOIN "purchase_orders" o ON o."id" = g."orderId"
             WHERE gl."itemId" = x."itemId" AND o."supplierId" = x."supplierId" ORDER BY g."createdAt" DESC LIMIT 1) AS "lastPrice"
         FROM "inv_item_suppliers" x JOIN "inv_items" i ON i."id" = x."itemId" JOIN "inv_suppliers" s ON s."id" = x."supplierId"
         ORDER BY i."name", s."name"`,
      ),
      this.db.query('SELECT "id", "name", "unit", "itemType" FROM "inv_items" WHERE "isActive" ORDER BY "name"'),
      this.db.query('SELECT "id", "name" FROM "inv_suppliers" WHERE "isActive" ORDER BY "name"'),
    ]);
    return { rows, items, suppliers };
  }

  // ربط صنف بمورد، ولو مربوط بيحدث السعر
  @Post(['supplier-items', 'purchase-prices'])
  async linkSupplier(@Body() d: SupplierItemDto) {
    await this.db.query(
      `INSERT INTO "inv_item_suppliers" ("itemId", "supplierId", "purchasePrice") VALUES ($1, $2, $3)
       ON CONFLICT ("itemId", "supplierId") DO UPDATE SET "purchasePrice" = COALESCE($3, "inv_item_suppliers"."purchasePrice")`,
      [d.itemId, d.supplierId, d.purchasePrice ?? null],
    );
    return { ok: true };
  }

  @Post('supplier-items/:itemId/:supplierId/delete')
  async unlinkSupplier(@Param('itemId', ParseUUIDPipe) itemId: string, @Param('supplierId', ParseUUIDPipe) supplierId: string) {
    await this.db.query('DELETE FROM "inv_item_suppliers" WHERE "itemId" = $1 AND "supplierId" = $2', [itemId, supplierId]);
    return { ok: true };
  }

  // ===== أصناف المخازن الفرعية =====
  @Get('store-items')
  async storeItems() {
    const [rows, stores, items] = await Promise.all([
      this.db.query(
        `SELECT x."storeId", x."itemId", x."minQty", x."maxQty", s."name" AS "store", i."code", i."name" AS "item", i."unit",
           COALESCE((SELECT sum(b."qty") FROM "stock_balances" b WHERE b."storeId" = x."storeId" AND b."itemId" = x."itemId"), 0)::int AS "qty"
         FROM "store_items" x JOIN "stores" s ON s."id" = x."storeId" JOIN "inv_items" i ON i."id" = x."itemId" ORDER BY s."name", i."name"`,
      ),
      this.db.query('SELECT "id", "name" FROM "stores" WHERE "isActive" AND NOT "isMain" ORDER BY "name"'),
      this.db.query('SELECT "id", "name" FROM "inv_items" WHERE "isActive" ORDER BY "name"'),
    ]);
    return { rows, stores, items };
  }

  @Post('store-items')
  async saveStoreItem(@Body() d: StoreItemDto) {
    if (d.maxQty !== undefined && d.maxQty < d.minQty) throw new BadRequestException('الحد الأقصى لازم يكون أكبر من أو يساوي حد الطلب');
    const [store] = await this.db.query('SELECT "isMain" FROM "stores" WHERE "id" = $1', [d.storeId]);
    if (!store || store.isMain) throw new BadRequestException('اختار مخزن فرعي');
    await this.db.query(
      `INSERT INTO "store_items" ("storeId", "itemId", "minQty", "maxQty") VALUES ($1, $2, $3, $4)
       ON CONFLICT ("storeId", "itemId") DO UPDATE SET "minQty" = $3, "maxQty" = $4`,
      [d.storeId, d.itemId, d.minQty, d.maxQty ?? null],
    );
    return { ok: true };
  }

  @Post('store-items/:storeId/:itemId/delete')
  async removeStoreItem(@Param('storeId', ParseUUIDPipe) storeId: string, @Param('itemId', ParseUUIDPipe) itemId: string) {
    await this.db.query('DELETE FROM "store_items" WHERE "storeId" = $1 AND "itemId" = $2', [storeId, itemId]);
    return { ok: true };
  }

  // ===== التصنيف المالي للمخازن الرئيسية =====
  @Get('store-financial')
  async storeFinancial() {
    const [rows, stores, categories] = await Promise.all([
      this.db.query(
        `SELECT x."storeId", x."lookupId", s."name" AS "store", l."name" AS "category"
         FROM "store_financial_categories" x JOIN "stores" s ON s."id" = x."storeId" JOIN "inv_lookups" l ON l."id" = x."lookupId" ORDER BY s."name", l."name"`,
      ),
      this.db.query('SELECT "id", "name" FROM "stores" WHERE "isActive" AND "isMain" ORDER BY "name"'),
      this.db.query(`SELECT "id", "name" FROM "inv_lookups" WHERE "kind" = 'financial' ORDER BY "name"`),
    ]);
    return { rows, stores, categories };
  }

  @Post('store-financial')
  async addStoreFinancial(@Body() d: StoreFinancialDto) {
    const [ok] = await this.db.query(
      `SELECT 1 AS "x" FROM "stores" s, "inv_lookups" l WHERE s."id" = $1 AND s."isMain" AND l."id" = $2 AND l."kind" = 'financial'`,
      [d.storeId, d.lookupId],
    );
    if (!ok) throw new BadRequestException('اختار مخزن رئيسي وتصنيف مالي');
    await this.db.query('INSERT INTO "store_financial_categories" ("storeId", "lookupId") VALUES ($1, $2) ON CONFLICT DO NOTHING', [d.storeId, d.lookupId]);
    return { ok: true };
  }

  @Post('store-financial/:storeId/:lookupId/delete')
  async removeStoreFinancial(@Param('storeId', ParseUUIDPipe) storeId: string, @Param('lookupId', ParseUUIDPipe) lookupId: string) {
    await this.db.query('DELETE FROM "store_financial_categories" WHERE "storeId" = $1 AND "lookupId" = $2', [storeId, lookupId]);
    return { ok: true };
  }
}
