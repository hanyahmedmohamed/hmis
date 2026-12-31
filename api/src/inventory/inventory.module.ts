import { RefListsController } from './ref-lists.controller';
import { ItemSetupController } from './item-setup.controller';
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
import { StockService } from './stock.service';
import { ConsignmentsController } from './consignments.controller';
import { StoresController } from './stores.controller';
import { TransfersController } from './transfers.controller';
import { ItemsController } from './items.controller';
import { IssuesController } from './issues.controller';
import { PurchaseRequestsController } from './purchase-requests.controller';
import { PricingTiersController } from './pricing-tiers.controller';
import { PurchaseOrdersController } from './purchase-orders.controller';
import { GoodsVoucherController } from './goods-voucher.controller';
import { SuppliersController } from './suppliers.controller';
import { ReturnsController } from './returns.controller';
import { StockReportsController } from './stock-reports.controller';
import { AdjustmentsController } from './adjustments.controller';
import { SupplierAccountsController } from './supplier-accounts.controller';  
import { PatientOrdersController } from './patient-orders.controller';
import { ChargesController } from './charges.controller';
import { CancellationsController } from './cancellations.controller';
import { CashierController } from './cashier.controller';
import { DeskController } from './desk.controller';
import { StockExtrasController } from './stock-extras.controller';
import { CustodyController } from './custody.controller';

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
  constructor(private db: DataSource, private stock: StockService) {}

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
    if (isIn) if (true as boolean) throw new BadRequestException('إضافة الرصيد من شاشة إذن الإضافة الخارجي بس');
    if (isIn && !d.supplierId) throw new BadRequestException('اختار المورد');
    if (!isIn && !d.department) throw new BadRequestException('اكتب القسم');
    await this.db.transaction(async (m) => {
      const [main] = await m.query('SELECT "id" FROM "stores" WHERE "isMain"');
      if (!main) throw new BadRequestException('مفيش مخزن رئيسي');
      if (isIn) {
        await this.stock.move(m, { storeId: main.id, itemId: d.itemId, qty: d.qty, type: 'receipt', unitCost: d.unitCost ?? 0, note: 'توريد', byUser: req.user.email });
        await this.stock.assertPriced(m, d.itemId);
        await m.query(
          `INSERT INTO "inv_moves" ("itemId", "type", "qty", "unitCost", "supplierId", "byUser") VALUES ($1, 'in', $2, $3, $4, $5)`,
          [d.itemId, d.qty, d.unitCost ?? 0, d.supplierId, req.user.email],
        );
      } else {
        await this.stock.issueFefo(m, { storeId: main.id, itemId: d.itemId, qty: d.qty, type: 'issue', note: d.department, byUser: req.user.email });
        await m.query(
          `INSERT INTO "inv_moves" ("itemId", "type", "qty", "department", "byUser") VALUES ($1, 'out', $2, $3, $4)`,
          [d.itemId, d.qty, d.department, req.user.email],
        );
      }
    });
    return { ok: true };
  }
}

import { MoreStockReportsController } from './more-stock-reports';

@Module({
  controllers: [InventoryController, PurchasesController, PricesController, CatalogController, CategoriesController, ListRulesController, NamesController, ListBaseController, StoresController, TransfersController,ItemsController, IssuesController,PurchaseRequestsController,PricingTiersController, PurchaseOrdersController,ReturnsController,StockReportsController, MoreStockReportsController,AdjustmentsController, SupplierAccountsController, PatientOrdersController, ChargesController, CancellationsController, CashierController, DeskController, StockExtrasController, ConsignmentsController, CustodyController, GoodsVoucherController, SuppliersController, ItemSetupController, RefListsController],

  providers: [StockService],
  exports: [StockService],
})
export class InventoryModule {}