import { BadRequestException, Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Min, MinLength } from 'class-validator';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import { StockService } from './stock.service';

export class ConsignReceiveDto {
  @IsUUID() supplierId: string;
  @IsUUID() storeId: string;
  @IsUUID() itemId: string;
  @IsInt() @Min(1) qty: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitCost: number;
  @IsString() @MinLength(1) docNo: string;
  @IsOptional() @IsString() batchNumber?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) expiryDate?: string;
}
export class ConsignReturnDto {
  @IsUUID() lineId: string;
  @IsInt() @Min(1) qty: number;
}
type U = { user: { email: string; role: string } };

@Controller('consignments')
@UseGuards(AuthGuard('jwt'))
export class ConsignmentsController {
  constructor(private db: DataSource, private stock: StockService) {}

  @Get()
  async list(@Req() req: U) {
    const admin = req.user.role === 'admin';
    const stores = await this.db.query(
      `SELECT s."id", s."name" FROM "stores" s WHERE s."isActive" AND ($2::boolean OR s."id" IN
        (SELECT p."storeId" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1)) ORDER BY s."name"`,
      [req.user.email, admin],
    );
    const ids = stores.map((s: { id: string }) => s.id);
    const [suppliers, items, lines] = await Promise.all([
      this.db.query('SELECT "id", "name" FROM "inv_suppliers" ORDER BY "name"'),
      this.db.query('SELECT "id", "name" FROM "inv_items" WHERE "isActive" ORDER BY "name"'),
      // المتبقي = أرصدة التشغيلة في كل المخازن + اللي في الطريق. المستهلك = المستلم - المرتجع - المتبقي
      this.db.query(
        `SELECT c.*, sp."name" AS "supplier", s."name" AS "store", i."name" AS "item",
           COALESCE((SELECT sum(b."qty") FROM "stock_balances" b WHERE b."itemId" = c."itemId" AND b."batchNumber" = c."batchNumber"), 0)::int
           + COALESCE((SELECT sum(l."qty") FROM "issue_shipment_lines" l JOIN "issue_shipments" h ON h."id" = l."shipmentId"
               WHERE h."status" = 'sent' AND l."itemId" = c."itemId" AND l."batchNumber" = c."batchNumber"), 0)::int
           + COALESCE((SELECT sum(x."qty" - x."consumedQty" - x."returnedQty") FROM "custody_lines" x WHERE x."itemId" = c."itemId" AND x."batchNumber" = c."batchNumber"), 0)::int AS "remaining"
         FROM "consignment_lines" c JOIN "inv_suppliers" sp ON sp."id" = c."supplierId" JOIN "stores" s ON s."id" = c."storeId" JOIN "inv_items" i ON i."id" = c."itemId"
         WHERE c."storeId" = ANY($1::uuid[]) ORDER BY c."createdAt" DESC LIMIT 200`,
        [ids],
      ),
    ]);
    return { stores, suppliers, items, lines };
  }

  @Post()
  async receive(@Body() d: ConsignReceiveDto, @Req() req: U) {
    await this.stock.assertAccess(req.user, d.storeId, 'receive');
    if (d.expiryDate && d.expiryDate <= new Date().toISOString().slice(0, 10)) throw new BadRequestException('تاريخ الصلاحية لازم يكون في المستقبل');
    const id = randomUUID();
    // تشغيلة مميزة عشان نتتبع بضاعة الأمانة وهي بتتحرك
    const batch = `AM-${id.slice(0, 8)}${d.batchNumber ? '-' + d.batchNumber.trim() : ''}`;
    await this.db.transaction(async (m) => {
      await m.query(
        'INSERT INTO "consignment_lines" ("id", "supplierId", "storeId", "itemId", "batchNumber", "expiryDate", "qty", "unitCost", "docNo", "byUser") VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, $9, $10)',
        [id, d.supplierId, d.storeId, d.itemId, batch, d.expiryDate ?? null, d.qty, d.unitCost, d.docNo.trim(), req.user.email],
      );
      await this.stock.move(m, { storeId: d.storeId, itemId: d.itemId, qty: d.qty, type: 'consign_in', batchNumber: batch, expiryDate: d.expiryDate ?? null, unitCost: d.unitCost, refType: 'consignment', refId: id, byUser: req.user.email });
      await this.stock.assertPriced(m, d.itemId);
    });
    return { ok: true };
  }

  @Post('return')
  async giveBack(@Body() d: ConsignReturnDto, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const [c] = await m.query(`SELECT *, to_char("expiryDate", 'YYYY-MM-DD') AS "exp" FROM "consignment_lines" WHERE "id" = $1 FOR UPDATE`, [d.lineId]);
      if (!c) throw new BadRequestException('الأمانة مش موجودة');
      await this.stock.assertAccess(req.user, c.storeId, 'return', m);
      // لو الرصيد في المخزن ده مش كفاية، move هترفض
      await this.stock.move(m, { storeId: c.storeId, itemId: c.itemId, qty: -d.qty, type: 'consign_return', batchNumber: c.batchNumber, expiryDate: c.exp, refType: 'consignment', refId: c.id, byUser: req.user.email });
      await m.query('UPDATE "consignment_lines" SET "returnedQty" = "returnedQty" + $2 WHERE "id" = $1', [c.id, d.qty]);
    });
    return { ok: true };
  }
}
