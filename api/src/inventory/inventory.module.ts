import { ListBaseController } from './list-base.controller';
import { NamesController } from './names.controller';
import { ListRulesController } from './list-rules.controller';
import { CategoriesController } from './categories.controller';
import { CatalogController } from './catalog.controller';
import { PricesController } from './prices.controller';
import { PurchasesController } from './purchases.controller';
import { BadRequestException, Body, Controller, Get, Module, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Min, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export class ItemDto {
  @IsString() @MinLength(2) name: string;
  @IsString() @MinLength(1) unit: string;
  @IsInt() @Min(0) minQty: number;
}
export class SupplierDto {
  @IsString() @MinLength(2) name: string;
  @IsOptional() @IsString() phone?: string;
}
export class MoveDto {
  @IsUUID() itemId: string;
  @IsIn(['in', 'out']) type: 'in' | 'out';
  @IsInt() @Min(1) qty: number;
  @IsOptional() @IsNumber() @Min(0) unitCost?: number;
  @IsOptional() @IsUUID() supplierId?: string;
  @IsOptional() @IsString() department?: string;
}

@Controller('inventory')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
@RequirePermissions(Permission.InventoryManage)
export class InventoryController {
  constructor(private db: DataSource) {}

  @Get()
  @RequirePermissions(Permission.InventoryManage)
  async all() {
    const [items, suppliers, moves] = await Promise.all([
      this.db.query('SELECT * FROM "inv_items" ORDER BY "name"'),
      this.db.query('SELECT * FROM "inv_suppliers" ORDER BY "name"'),
      this.db.query('SELECT m.*, i."name" AS "item", s."name" AS "supplier" FROM "inv_moves" m JOIN "inv_items" i ON i."id" = m."itemId" LEFT JOIN "inv_suppliers" s ON s."id" = m."supplierId" ORDER BY m."createdAt" DESC LIMIT 100'),
    ]);
    return { items, suppliers, moves };
  }

  @Post('items')
  @RequirePermissions(Permission.InventoryManage)
  async item(@Body() d: ItemDto) {
    await this.db.query('INSERT INTO "inv_items" ("name", "unit", "minQty") VALUES ($1, $2, $3) ON CONFLICT ("name") DO NOTHING', [d.name, d.unit, d.minQty]);
    return { ok: true };
  }

  @Post('suppliers')
  @RequirePermissions(Permission.InventoryManage)
  async supplier(@Body() d: SupplierDto) {
    await this.db.query('INSERT INTO "inv_suppliers" ("name", "phone") VALUES ($1, $2) ON CONFLICT ("name") DO NOTHING', [d.name, d.phone ?? null]);
    return { ok: true };
  }

  @Post('moves')
  @RequirePermissions(Permission.InventoryManage)
  async move(@Body() d: MoveDto, @Req() req: { user: { email: string } }) {
    const isIn = d.type === 'in';
    if (isIn && !d.supplierId) throw new BadRequestException('اختار المورد');
    if (!isIn && !d.department) throw new BadRequestException('اكتب القسم');
    const change = isIn ? '"qty" + $2::int WHERE "id" = $1::uuid' : '"qty" - $2::int WHERE "id" = $1::uuid AND "qty" >= $2::int';
    const rows = await this.db.query(
      `WITH u AS (UPDATE "inv_items" SET "qty" = ${change} RETURNING "id")
       INSERT INTO "inv_moves" ("itemId", "type", "qty", "unitCost", "supplierId", "department", "byUser")
       SELECT "id", $3::varchar, $2::int, $4::numeric, $5::uuid, $6::varchar, $7::varchar FROM u RETURNING "id"`,
      [d.itemId, d.qty, d.type, isIn ? (d.unitCost ?? 0) : null, isIn ? d.supplierId : null, isIn ? null : d.department, req.user.email],
    );
    if (!rows.length) throw new BadRequestException('الرصيد مش كفاية');
    return { ok: true };
  }
}

@Module({ controllers: [InventoryController, PurchasesController, PricesController, CatalogController, CategoriesController, ListRulesController, NamesController, ListBaseController] })
export class InventoryModule {}







