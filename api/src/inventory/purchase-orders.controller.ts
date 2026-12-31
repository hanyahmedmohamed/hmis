import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Min, MinLength, ValidateNested } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';
import { StockService } from './stock.service';

export class PricedItemDto {
  @IsUUID() itemId: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitPrice: number;
}
export class OrderDto {
  @IsUUID() requestId: string;
  @IsUUID() supplierId: string;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => PricedItemDto) prices: PricedItemDto[];
}
export class RecvLineDto {
  @IsUUID() orderLineId: string;
  @IsInt() @Min(1) qty: number;
  @IsOptional() @IsString() batchNumber?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) expiryDate?: string;
}
export class ReceiptDto {
  @IsUUID() orderId: string;
  @IsUUID() storeId: string;
  @IsString() @MinLength(1) invoiceNo: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) invoiceDate: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => RecvLineDto) lines: RecvLineDto[];
}
export class CostDto {
  @IsUUID() id: string;
  @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) unitCost: number;
}
export class ApproveDto {
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => CostDto) costs?: CostDto[];
}
type U = { user: { email: string; role: string; permissions?: string[] } };

@Controller('purchase-orders')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class PurchaseOrdersController {
  constructor(private db: DataSource, private stock: StockService) {}

  @Get()
  async list(@Req() req: U) {
    const admin = req.user.role === 'admin';
    const perms = req.user.permissions ?? [];
    const canOrder = admin || perms.includes(Permission.InventoryManage);
    const canAccounts = admin || perms.includes(Permission.AccountsManage);
    const receiveStoreIds: string[] = admin
      ? (await this.db.query('SELECT "id" FROM "stores"')).map((s: { id: string }) => s.id)
      : (await this.db.query(
          `SELECT p."storeId" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1 AND 'receive' = ANY(p."actions")`,
          [req.user.email],
        )).map((s: { storeId: string }) => s.storeId);

    const orders = await this.db.query(
      `SELECT o.*, s."name" AS "store", sp."name" AS "supplier",
        (SELECT json_agg(json_build_object('id', l."id", 'item', i."name", 'qty', l."qty", 'unitPrice', l."unitPrice", 'receivedQty', l."receivedQty") ORDER BY i."name")
           FROM "purchase_order_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE l."orderId" = o."id") AS "lines",
        (SELECT json_agg(json_build_object('id', g."id", 'invoiceNo', g."invoiceNo", 'invoiceDate', g."invoiceDate", 'status', g."status", 'receivedBy', g."receivedBy", 'store', (SELECT st."name" FROM "stores" st WHERE st."id" = COALESCE(g."storeId", o."storeId")),
            'lines', (SELECT json_agg(json_build_object('id', gl."id", 'item', i2."name", 'qty', gl."qty", 'unitCost', gl."unitCost", 'batch', gl."batchNumber"))
                      FROM "goods_receipt_lines" gl JOIN "inv_items" i2 ON i2."id" = gl."itemId" WHERE gl."receiptId" = g."id")) ORDER BY g."createdAt")
           FROM "goods_receipts" g WHERE g."orderId" = o."id") AS "receipts"
       FROM "purchase_orders" o JOIN "stores" s ON s."id" = o."storeId" JOIN "inv_suppliers" sp ON sp."id" = o."supplierId"
       WHERE $1::boolean OR o."storeId" = ANY($2::uuid[]) OR (cardinality($2::uuid[]) > 0 AND o."status" IN ('sent', 'partial'))
       ORDER BY o."createdAt" DESC LIMIT 100`,
      [canOrder || canAccounts, receiveStoreIds],
    );
    const requests = canOrder
      ? await this.db.query(
          `SELECT r."id", s."name" AS "store", r."requestedBy",
            (SELECT json_agg(json_build_object('itemId', l."itemId", 'item', i."name", 'qty', l."qty") ORDER BY i."name")
               FROM "purchase_request_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE l."requestId" = r."id") AS "lines"
           FROM "purchase_requests" r JOIN "stores" s ON s."id" = r."storeId" WHERE r."status" = 'approved' ORDER BY r."createdAt"`,
        )
      : [];
    const suppliers = canOrder ? await this.db.query('SELECT "id", "name" FROM "inv_suppliers" WHERE "isActive" ORDER BY "name"') : [];
    const stores = await this.db.query('SELECT "id", "name" FROM "stores" WHERE "isActive" AND "id" = ANY($1::uuid[]) ORDER BY "isMain" DESC, "name"', [receiveStoreIds]);
    return { stores, canOrder, canAccounts, receiveStoreIds, orders, requests, suppliers };
  }

  // تحويل طلب شراء معتمد لأمر توريد
  @Post()
  @RequirePermissions(Permission.InventoryManage)
  async create(@Body() d: OrderDto, @Req() req: U) {
    return this.db.transaction(async (m) => {
      const [r] = await m.query('SELECT * FROM "purchase_requests" WHERE "id" = $1 FOR UPDATE', [d.requestId]);
      if (!r || r.status !== 'approved') throw new BadRequestException('الطلب مش معتمد أو اتحول قبل كده');
      const lines: { itemId: string; qty: number }[] = await m.query('SELECT "itemId", "qty" FROM "purchase_request_lines" WHERE "requestId" = $1', [r.id]);
      const price = new Map(d.prices.map((p) => [p.itemId, p.unitPrice]));
      if (lines.some((l) => !price.has(l.itemId))) throw new BadRequestException('اكتب سعر لكل صنف');
      const [o] = await m.query('INSERT INTO "purchase_orders" ("requestId", "supplierId", "storeId", "createdBy") VALUES ($1, $2, $3, $4) RETURNING "id"', [r.id, d.supplierId, r.storeId, req.user.email]);
      for (const l of lines) await m.query('INSERT INTO "purchase_order_lines" ("orderId", "itemId", "qty", "unitPrice") VALUES ($1, $2, $3, $4)', [o.id, l.itemId, l.qty, price.get(l.itemId)]);
      await m.query(`UPDATE "purchase_requests" SET "status" = 'ordered' WHERE "id" = $1`, [r.id]);
      return { id: o.id };
    });
  }

  // إغلاق أمر التوريد: المتبقي مش هيتستلم. الفواتير المعلقة تتعتمد عادي
  @Patch(':id/close')
  @RequirePermissions(Permission.InventoryManage)
  async close(@Param('id', ParseUUIDPipe) id: string) {
    const rows = await this.db.query(`WITH u AS (UPDATE "purchase_orders" SET "status" = 'closed' WHERE "id" = $1 AND "status" IN ('sent', 'partial') RETURNING "id") SELECT "id" FROM u`, [id]);
    if (!rows.length) throw new BadRequestException('الأمر مش مفتوح');
    return { ok: true };
  }

  // أمين المخزن يسجل الاستلام بالفاتورة
  @Post('receipts')
  async receive(@Body() d: ReceiptDto, @Req() req: U) {
    return this.db.transaction(async (m) => {
      const [o] = await m.query('SELECT * FROM "purchase_orders" WHERE "id" = $1 FOR UPDATE', [d.orderId]);
      if (!o) throw new BadRequestException('أمر التوريد مش موجود');
      await this.stock.assertAccess(req.user, d.storeId, 'receive', m);
      if (o.status === 'closed') throw new BadRequestException('أمر التوريد مقفول');
      const today = new Date().toISOString().slice(0, 10);
      const [g] = await m.query('INSERT INTO "goods_receipts" ("orderId", "invoiceNo", "invoiceDate", "receivedBy", "storeId") VALUES ($1, $2, $3, $4, $5) RETURNING "id"', [o.id, d.invoiceNo.trim(), d.invoiceDate, req.user.email, d.storeId]);
      for (const l of d.lines) {
        if (l.expiryDate && l.expiryDate <= today) throw new BadRequestException('تاريخ الصلاحية لازم يكون في المستقبل');
        const [ol] = await m.query('SELECT * FROM "purchase_order_lines" WHERE "id" = $1 AND "orderId" = $2 FOR UPDATE', [l.orderLineId, o.id]);
        if (!ol) throw new BadRequestException('صنف مش في أمر التوريد');
        if (l.qty > ol.qty - ol.receivedQty) throw new BadRequestException('الكمية أكبر من المتبقي في أمر التوريد');
        await m.query('UPDATE "purchase_order_lines" SET "receivedQty" = "receivedQty" + $2 WHERE "id" = $1', [ol.id, l.qty]);
        await m.query(
          'INSERT INTO "goods_receipt_lines" ("receiptId", "orderLineId", "itemId", "qty", "unitCost", "batchNumber", "expiryDate") VALUES ($1, $2, $3, $4, $5, $6, $7::date)',
          [g.id, ol.id, ol.itemId, l.qty, ol.unitPrice, l.batchNumber ?? '', l.expiryDate ?? null],
        );
      }
      await this.refresh(m, o.id);
      return { id: g.id };
    });
  }

  // الحسابات توافق (وممكن تعدّل سعر الفاتورة)
  @Patch('receipts/:id/approve')
  @RequirePermissions(Permission.AccountsManage)
  async approve(@Param('id', ParseUUIDPipe) id: string, @Body() d: ApproveDto, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const [g] = await m.query('SELECT * FROM "goods_receipts" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!g || g.status !== 'pending') throw new BadRequestException('الفاتورة دي مش مستنية اعتماد');
      const [o] = await m.query('SELECT * FROM "purchase_orders" WHERE "id" = $1', [g.orderId]);
      const edits = new Map((d.costs ?? []).map((c) => [c.id, c.unitCost]));
      const lines: { id: string; itemId: string; qty: number; unitCost: string; batchNumber: string; expiryDate: string | null; salePrice: string | null }[] = await m.query(
        `SELECT "id", "itemId", "qty", "unitCost", "salePrice", "batchNumber", to_char("expiryDate", 'YYYY-MM-DD') AS "expiryDate" FROM "goods_receipt_lines" WHERE "receiptId" = $1`,
        [id],
      );
      for (const l of lines) {
        const cost = edits.get(l.id) ?? Number(l.unitCost);
        await m.query('UPDATE "goods_receipt_lines" SET "unitCost" = $2 WHERE "id" = $1', [l.id, cost]);
        const batch = await this.stock.move(m, { storeId: g.storeId ?? o.storeId, itemId: l.itemId, qty: l.qty, type: 'receipt', unitCost: cost, expiryDate: l.expiryDate, refType: 'goods_receipt', refId: id, byUser: req.user.email });
        await m.query('UPDATE "goods_receipt_lines" SET "batchNumber" = $2 WHERE "id" = $1', [l.id, batch]);
        // الدوا بسعره المكتوب في الإذن، والمستلزم بالشرائح
        const [i] = await m.query(`SELECT ("drugId" IS NOT NULL OR COALESCE("itemType", '') = 'drug') AS "isDrug" FROM "inv_items" WHERE "id" = $1`, [l.itemId]);
        const price = i.isDrug ? (l.salePrice !== null ? Number(l.salePrice) : null) : await this.priceFor(m, cost);
        if (price !== null) await m.query('UPDATE "inv_items" SET "salePrice" = $2 WHERE "id" = $1', [l.itemId, price]);
        if (i.isDrug && price !== null) await m.query('UPDATE "drugs" SET "salePrice" = $2 WHERE "id" = (SELECT "drugId" FROM "inv_items" WHERE "id" = $1)', [l.itemId, price]);
      }
      await m.query(`UPDATE "goods_receipts" SET "status" = 'approved', "decidedBy" = $2 WHERE "id" = $1`, [id, req.user.email]);
    });
    return { ok: true };
  }

  // أو ترفض: الكمية ترجع متبقية في أمر التوريد
  @Patch('receipts/:id/reject')
  @RequirePermissions(Permission.AccountsManage)
  async reject(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const [g] = await m.query('SELECT * FROM "goods_receipts" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!g || g.status !== 'pending') throw new BadRequestException('الفاتورة دي مش مستنية اعتماد');
      const lines: { orderLineId: string; qty: number }[] = await m.query('SELECT "orderLineId", "qty" FROM "goods_receipt_lines" WHERE "receiptId" = $1', [id]);
      for (const l of lines) await m.query('UPDATE "purchase_order_lines" SET "receivedQty" = "receivedQty" - $2 WHERE "id" = $1', [l.orderLineId, l.qty]);
      await m.query(`UPDATE "goods_receipts" SET "status" = 'rejected', "decidedBy" = $2 WHERE "id" = $1`, [id, req.user.email]);
      await this.refresh(m, g.orderId);
      await m.query(`UPDATE "purchase_orders" SET "status" = 'closed' WHERE "id" = $1 AND "requestId" IS NULL`, [g.orderId]);
    });
    return { ok: true };
  }

  // سعر البيع من الشرائح اللي المستخدم حددها (null لو مفيش شريحة مناسبة)
  private async priceFor(m: EntityManager, cost: number): Promise<number | null> {
    const [t] = await m.query('SELECT "pct", "kind" FROM "pricing_tiers" WHERE "fromCost" <= $1 AND ("toCost" IS NULL OR $1 < "toCost") ORDER BY "fromCost" DESC LIMIT 1', [cost]);
    if (!t) return null;
    const pct = Number(t.pct);
    const price = t.kind === 'markup' ? cost * (1 + pct / 100) : (cost * pct) / 100;
    return Math.round(price * 100) / 100;
  }

  private async refresh(m: EntityManager, orderId: string) {
    const [c] = await m.query('SELECT bool_and("receivedQty" >= "qty") AS "done", bool_or("receivedQty" > 0) AS "any" FROM "purchase_order_lines" WHERE "orderId" = $1', [orderId]);
    await m.query(`UPDATE "purchase_orders" SET "status" = $2 WHERE "id" = $1 AND "status" <> 'closed'`, [orderId, !c.any ? 'sent' : c.done ? 'received' : 'partial']);
  }
}
