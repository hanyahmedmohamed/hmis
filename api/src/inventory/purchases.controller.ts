import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';
import { StockService } from './stock.service';

export class OrderDto {
  @IsUUID() supplierId: string;
  @IsIn(['drug', 'item']) kind: 'drug' | 'item';
  @IsUUID() targetId: string;
  @IsInt() @Min(1) qty: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitCost: number;
}
export class ReceiveDto {
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) salePrice?: number;
  @IsOptional() @IsString() batchNumber?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) expiryDate?: string;
}
export class SupplierPaymentDto {
  @IsUUID() supplierId: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
}
type U = { user: { email: string } };

const BALANCE = `COALESCE((SELECT SUM("qty" * "unitCost") FROM "inv_orders" WHERE "supplierId" = s."id" AND "status" = 'received'), 0)
  - COALESCE((SELECT SUM("amount") FROM "inv_payments" WHERE "supplierId" = s."id"), 0)`;

@Controller('purchases')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class PurchasesController {
  constructor(private db: DataSource, private stock: StockService) {}

  @Get()
  @RequirePermissions(Permission.InventoryManage, Permission.PurchaseApprove)
  async all() {
    const [items, drugs, suppliers, orders] = await Promise.all([
      this.db.query('SELECT "id", "name" FROM "inv_items" ORDER BY "name"'),
      this.db.query('SELECT "id", "name" FROM "drugs" ORDER BY "name"'),
      this.db.query(`SELECT s."id", s."name", ${BALANCE} AS "balance" FROM "inv_suppliers" s ORDER BY s."name"`),
      this.db.query(`SELECT o.*, COALESCE(i."name", d."name") AS "item", s."name" AS "supplier"
        FROM "inv_orders" o
        LEFT JOIN "inv_items" i ON i."id" = o."itemId"
        LEFT JOIN "drugs" d ON d."id" = o."drugId"
        JOIN "inv_suppliers" s ON s."id" = o."supplierId"
        ORDER BY o."createdAt" DESC LIMIT 100`),
    ]);
    return { items, drugs, suppliers, orders };
  }

  @Post()
  @RequirePermissions(Permission.InventoryManage)
  async create(@Body() d: OrderDto, @Req() req: U) {
    const isDrug = d.kind === 'drug';
    await this.db.query(
      'INSERT INTO "inv_orders" ("supplierId", "itemId", "drugId", "qty", "unitCost", "createdBy") VALUES ($1, $2, $3, $4, $5, $6)',
      [d.supplierId, isDrug ? null : d.targetId, isDrug ? d.targetId : null, d.qty, d.unitCost, req.user.email],
    );
    return { ok: true };
  }

  @Patch(':id/approve')
  @RequirePermissions(Permission.PurchaseApprove)
  async approve(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    const rows = await this.db.query(`WITH u AS (UPDATE "inv_orders" SET "status" = 'approved', "approvedBy" = $2 WHERE "id" = $1 AND "status" = 'pending' RETURNING "id") SELECT "id" FROM u`, [id, req.user.email]);
    if (!rows.length) throw new BadRequestException('الأمر مش في انتظار الاعتماد');
    return { ok: true };
  }

  @Patch(':id/receive')
  @RequirePermissions(Permission.InventoryManage)
  async receive(@Param('id', ParseUUIDPipe) id: string, @Body() d: ReceiveDto, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const rows = await m.query(`WITH u AS (UPDATE "inv_orders" SET "status" = 'received' WHERE "id" = $1 AND "status" = 'approved' RETURNING *) SELECT * FROM u`, [id]);
      if (!rows.length) throw new BadRequestException('لازم الأمر يتعتمد الأول');
      const o = rows[0];
      if (o.drugId) {
        if (!d.salePrice) throw new BadRequestException('سعر البيع مطلوب للدواء');
        if (!d.expiryDate) throw new BadRequestException('اكتب تاريخ الصلاحية');
        if (d.expiryDate <= new Date().toISOString().slice(0, 10)) throw new BadRequestException('تاريخ الصلاحية لازم يكون في المستقبل');
        const [item] = await m.query('SELECT "id" FROM "inv_items" WHERE "drugId" = $1', [o.drugId]);
        const [store] = await m.query(`SELECT "id" FROM "stores" WHERE "kind" = 'pharmacy' AND "isActive" LIMIT 1`);
        if (!item || !store) throw new BadRequestException('الدواء أو مخزن الصيدلية مش متسجل في نظام المخازن');
        await this.stock.move(m, { storeId: store.id, itemId: item.id, qty: o.qty, type: 'receipt', unitCost: Number(o.unitCost), batchNumber: d.batchNumber, expiryDate: d.expiryDate, refType: 'order', refId: o.id, byUser: req.user.email });
        await m.query('UPDATE "drugs" SET "salePrice" = $2 WHERE "id" = $1', [o.drugId, d.salePrice]);
      } else {
        const [main] = await m.query('SELECT "id" FROM "stores" WHERE "isMain"');
        if (!main) throw new BadRequestException('مفيش مخزن رئيسي');
        await this.stock.move(m, { storeId: main.id, itemId: o.itemId, qty: o.qty, type: 'receipt', unitCost: Number(o.unitCost), batchNumber: d.batchNumber, expiryDate: d.expiryDate ?? null, refType: 'order', refId: o.id, byUser: req.user.email });
        // المستلزم سعره من الشرائح
        const [p] = await m.query(`SELECT round(CASE WHEN "kind" = 'markup' THEN $1::numeric * (1 + "pct" / 100) ELSE $1::numeric * "pct" / 100 END, 2) AS "price"
          FROM "pricing_tiers" WHERE "fromCost" <= $1::numeric AND ("toCost" IS NULL OR $1::numeric < "toCost") ORDER BY "fromCost" DESC LIMIT 1`, [o.unitCost]);
        if (!p) throw new BadRequestException('مفيش شريحة تسعير للتكلفة دي');
        await m.query('UPDATE "inv_items" SET "salePrice" = $2 WHERE "id" = $1', [o.itemId, p.price]);
        await m.query(`INSERT INTO "inv_moves" ("itemId", "type", "qty", "unitCost", "supplierId", "byUser") VALUES ($1, 'in', $2, $3, $4, $5)`, [o.itemId, o.qty, o.unitCost, o.supplierId, req.user.email]);
      }
    });
    return { ok: true };
  }

  @Post('payments')
  @RequirePermissions(Permission.PurchaseApprove)
  async pay(@Body() d: SupplierPaymentDto, @Req() req: U) {
    await this.db.transaction(async (m) => {
      await m.query('SELECT 1 FROM "inv_suppliers" WHERE "id" = $1 FOR UPDATE', [d.supplierId]);
      const [s] = await m.query(`SELECT ${BALANCE} AS "balance" FROM "inv_suppliers" s WHERE s."id" = $1`, [d.supplierId]);
      if (!s || d.amount > Number(s.balance)) throw new BadRequestException('المبلغ أكبر من المستحق');
      await m.query('INSERT INTO "inv_payments" ("supplierId", "amount", "byUser") VALUES ($1, $2, $3)', [d.supplierId, d.amount, req.user.email]);
    });
    return { ok: true };
  }
}