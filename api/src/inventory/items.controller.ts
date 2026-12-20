import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Min, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';
import { StockService } from './stock.service';

export class NewItemDto {
  @IsOptional() @Matches(/^[A-Za-z0-9\-_.]{1,30}$/, { message: 'الكود حروف إنجليزي وأرقام بس' }) code?: string;
  @IsString() @MinLength(2) name: string;
  @IsString() @MinLength(1) unit: string;
  @IsInt() @Min(0) minQty: number;
  @IsOptional() @IsUUID() categoryId?: string;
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
  list() {
    return this.db.query(
      `SELECT i."id", i."code", i."name", i."unit", i."minQty", i."avgCost", i."qty", i."categoryId", c."name" AS "category"
       FROM "inv_items" i LEFT JOIN "inv_categories" c ON c."id" = i."categoryId" WHERE i."isActive" ORDER BY i."name"`,
    );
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
      const rows = await this.db.query(
        'INSERT INTO "inv_items" ("code", "name", "unit", "minQty", "categoryId") VALUES ($1, $2, $3, $4, $5) RETURNING "id"',
        [d.code?.toUpperCase() ?? null, d.name.trim(), d.unit.trim(), d.minQty, d.categoryId ?? null],
      );
      return rows[0];
    } catch {
      throw new BadRequestException('الاسم أو الكود موجود قبل كده');
    }
  }

  @Put(':id')
  @RequirePermissions(Permission.InventoryManage)
  async edit(@Param('id', ParseUUIDPipe) id: string, @Body() d: NewItemDto) {
    try {
      await this.db.query(
        'UPDATE "inv_items" SET "code" = $2, "name" = $3, "unit" = $4, "minQty" = $5, "categoryId" = $6 WHERE "id" = $1',
        [id, d.code?.toUpperCase() ?? null, d.name.trim(), d.unit.trim(), d.minQty, d.categoryId ?? null],
      );
    } catch {
      throw new BadRequestException('الاسم أو الكود مستخدم في صنف تاني');
    }
    return { ok: true };
  }

  // إضافة رصيد لمخزن (رصيد افتتاحي أو استلام يدوي) — بصلاحية "receive" على المخزن
  @Post('add-stock')
  async addStock(@Body() d: AddStockDto, @Req() req: U) {
    await this.stock.assertAccess(req.user, d.storeId, 'receive');
    await this.db.transaction(async (m) => {
      await this.stock.move(m, {
        storeId: d.storeId, itemId: d.itemId, qty: d.qty, type: 'receipt', unitCost: d.unitCost,
        batchNumber: d.batchNumber, expiryDate: d.expiryDate ?? null, note: 'إضافة يدوية', byUser: req.user.email,
      });
    });
    return { ok: true };
  }
}