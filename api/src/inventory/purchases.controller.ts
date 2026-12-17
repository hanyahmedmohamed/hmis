import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsInt, IsNumber, IsUUID, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export class OrderDto {
  @IsUUID() supplierId: string;
  @IsUUID() itemId: string;
  @IsInt() @Min(1) qty: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitCost: number;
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
  constructor(private db: DataSource) {}

  @Get()
  @RequirePermissions(Permission.InventoryManage, Permission.PurchaseApprove)
  async all() {
    const [items, suppliers, orders] = await Promise.all([
      this.db.query('SELECT "id", "name" FROM "inv_items" ORDER BY "name"'),
      this.db.query(`SELECT s."id", s."name", ${BALANCE} AS "balance" FROM "inv_suppliers" s ORDER BY s."name"`),
      this.db.query('SELECT o.*, i."name" AS "item", s."name" AS "supplier" FROM "inv_orders" o JOIN "inv_items" i ON i."id" = o."itemId" JOIN "inv_suppliers" s ON s."id" = o."supplierId" ORDER BY o."createdAt" DESC LIMIT 100'),
    ]);
    return { items, suppliers, orders };
  }

  @Post()
  @RequirePermissions(Permission.InventoryManage)
  async create(@Body() d: OrderDto, @Req() req: U) {
    await this.db.query('INSERT INTO "inv_orders" ("supplierId", "itemId", "qty", "unitCost", "createdBy") VALUES ($1, $2, $3, $4, $5)',
      [d.supplierId, d.itemId, d.qty, d.unitCost, req.user.email]);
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
  async receive(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    const rows = await this.db.query(
      `WITH o AS (UPDATE "inv_orders" SET "status" = 'received' WHERE "id" = $1 AND "status" = 'approved' RETURNING *),
       u AS (UPDATE "inv_items" i SET "qty" = i."qty" + o."qty" FROM o WHERE i."id" = o."itemId")
       INSERT INTO "inv_moves" ("itemId", "type", "qty", "unitCost", "supplierId", "byUser")
       SELECT "itemId", 'in', "qty", "unitCost", "supplierId", $2::varchar FROM o RETURNING "id"`,
      [id, req.user.email]);
    if (!rows.length) throw new BadRequestException('لازم الأمر يتعتمد الأول');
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
