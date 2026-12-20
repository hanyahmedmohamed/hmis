import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Min, MinLength, ValidateNested } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { StockService } from './stock.service';

export class RetLineDto {
  @IsUUID() itemId: string;
  @IsInt() @Min(1) qty: number;
  @IsOptional() @IsString() batchNumber?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) expiryDate?: string;
}
export class ReturnDto {
  @IsIn(['supplier', 'department', 'store']) kind: 'supplier' | 'department' | 'store';
  @IsUUID() storeId: string; // المخزن اللي بيرتجع منه (مورد/مخزن) أو اللي بيستلم الارتجاع (إدارة)
  @IsOptional() @IsUUID() toStoreId?: string;
  @IsOptional() @IsUUID() supplierId?: string;
  @IsOptional() @IsUUID() departmentId?: string;
  @IsString() @MinLength(2) reason: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => RetLineDto) lines: RetLineDto[];
}
type U = { user: { email: string; role: string } };
type Row = { batchNumber: string; expiryDate: string | null; qty: number };

@Controller('returns')
@UseGuards(AuthGuard('jwt'))
export class ReturnsController {
  constructor(private db: DataSource, private stock: StockService) {}

  @Get('options')
  async options(@Req() req: U) {
    const admin = req.user.role === 'admin';
    const [stores, items, suppliers, departments] = await Promise.all([
      this.db.query('SELECT "id", "name" FROM "stores" WHERE "isActive" ORDER BY "isMain" DESC, "name"'),
      this.db.query('SELECT "id", "name" FROM "inv_items" WHERE "isActive" ORDER BY "name"'),
      this.db.query('SELECT "id", "name" FROM "inv_suppliers" ORDER BY "name"'),
      this.db.query('SELECT "id", "name" FROM "departments" WHERE "isActive" ORDER BY "name"'),
    ]);
    const mine: { storeId: string; actions: string[] }[] = await this.db.query(
      'SELECT p."storeId", p."actions" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1',
      [req.user.email],
    );
    const has = (a: string): string[] => (admin ? stores.map((s: { id: string }) => s.id) : mine.filter((p) => p.actions.includes(a)).map((p) => p.storeId));
    return { stores, items, suppliers, departments, returnStoreIds: has('return'), receiveStoreIds: has('receive') };
  }

  @Get()
  list(@Req() req: U) {
    return this.db.query(
      `SELECT r.*, s."name" AS "store", t."name" AS "toStore", d."name" AS "department", sp."name" AS "supplier",
        (SELECT json_agg(json_build_object('item', i."name", 'qty', l."qty", 'batch', l."batchNumber") ORDER BY i."name")
           FROM "stock_return_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE l."returnId" = r."id") AS "lines"
       FROM "stock_returns" r
       JOIN "stores" s ON s."id" = r."storeId"
       LEFT JOIN "stores" t ON t."id" = r."toStoreId"
       LEFT JOIN "departments" d ON d."id" = r."departmentId"
       LEFT JOIN "inv_suppliers" sp ON sp."id" = r."supplierId"
       WHERE $2::boolean OR r."createdBy" = $1
          OR r."storeId" IN (SELECT p."storeId" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1)
          OR r."toStoreId" IN (SELECT p."storeId" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1)
       ORDER BY r."createdAt" DESC LIMIT 100`,
      [req.user.email, req.user.role === 'admin'],
    );
  }

  @Post()
  async create(@Body() d: ReturnDto, @Req() req: U) {
    if (d.kind === 'supplier' && !d.supplierId) throw new BadRequestException('اختار المورد');
    if (d.kind === 'department' && !d.departmentId) throw new BadRequestException('اختار الإدارة');
    if (d.kind === 'store') {
      if (!d.toStoreId) throw new BadRequestException('اختار المخزن المستلم');
      if (d.toStoreId === d.storeId) throw new BadRequestException('المخزن المرسل والمستلم نفس المخزن');
    }
    await this.stock.assertAccess(req.user, d.storeId, 'return');
    return this.db.transaction(async (m) => {
      const [r] = await m.query(
        'INSERT INTO "stock_returns" ("kind", "storeId", "toStoreId", "departmentId", "supplierId", "reason", "status", "createdBy") VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING "id"',
        [d.kind, d.storeId, d.kind === 'store' ? d.toStoreId : null, d.kind === 'department' ? d.departmentId : null, d.kind === 'supplier' ? d.supplierId : null, d.reason.trim(), d.kind === 'store' ? 'sent' : 'done', req.user.email],
      );
      for (const l of d.lines) {
        if (d.kind === 'department') {
          await this.stock.move(m, { storeId: d.storeId, itemId: l.itemId, qty: l.qty, type: 'return_in', batchNumber: l.batchNumber, expiryDate: l.expiryDate ?? null, refType: 'stock_return', refId: r.id, note: d.reason, byUser: req.user.email });
          await m.query('INSERT INTO "stock_return_lines" ("returnId", "itemId", "batchNumber", "expiryDate", "qty") VALUES ($1, $2, $3, $4::date, $5)', [r.id, l.itemId, l.batchNumber ?? '', l.expiryDate ?? null, l.qty]);
        } else {
          for (const b of await this.take(m, d.storeId, l.itemId, l.qty, l.batchNumber)) {
            await this.stock.move(m, { storeId: d.storeId, itemId: l.itemId, qty: -b.qty, type: d.kind === 'supplier' ? 'return_out' : 'transfer_out', batchNumber: b.batchNumber, expiryDate: b.expiryDate, refType: 'stock_return', refId: r.id, note: d.reason, byUser: req.user.email });
            await m.query('INSERT INTO "stock_return_lines" ("returnId", "itemId", "batchNumber", "expiryDate", "qty") VALUES ($1, $2, $3, $4::date, $5)', [r.id, l.itemId, b.batchNumber, b.expiryDate, b.qty]);
          }
        }
      }
      return { id: r.id };
    });
  }

  @Patch(':id/receive')
  receive(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    return this.decide(id, true, req);
  }

  @Patch(':id/reject')
  reject(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    return this.decide(id, false, req);
  }

  private async decide(id: string, accept: boolean, req: U) {
    await this.db.transaction(async (m) => {
      const [r] = await m.query('SELECT * FROM "stock_returns" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!r || r.kind !== 'store' || r.status !== 'sent') throw new BadRequestException('الارتجاع ده مش في الطريق');
      await this.stock.assertAccess(req.user, r.toStoreId, 'receive', m);
      const lines: { itemId: string; batchNumber: string; expiryDate: string | null; qty: number }[] = await m.query(
        `SELECT "itemId", "batchNumber", to_char("expiryDate", 'YYYY-MM-DD') AS "expiryDate", "qty" FROM "stock_return_lines" WHERE "returnId" = $1`,
        [id],
      );
      for (const l of lines) {
        await this.stock.move(m, {
          storeId: accept ? r.toStoreId : r.storeId, itemId: l.itemId, qty: l.qty, type: accept ? 'transfer_in' : 'return_in',
          batchNumber: l.batchNumber, expiryDate: l.expiryDate, refType: 'stock_return', refId: id, note: accept ? undefined : 'رفض استلام الارتجاع', byUser: req.user.email,
        });
      }
      await m.query('UPDATE "stock_returns" SET "status" = $2, "decidedBy" = $3 WHERE "id" = $1', [id, accept ? 'received' : 'rejected', req.user.email]);
    });
    return { ok: true };
  }

  // بياخد الكمية من الدفعات (الأقرب انتهاءً الأول، حتى المنتهية)
  private async take(m: EntityManager, storeId: string, itemId: string, qty: number, batch?: string): Promise<Row[]> {
    const rows: Row[] = await m.query(
      `SELECT "batchNumber", to_char("expiryDate", 'YYYY-MM-DD') AS "expiryDate", "qty" FROM "stock_balances"
       WHERE "storeId" = $1 AND "itemId" = $2 AND "qty" > 0 AND ($3::text IS NULL OR "batchNumber" = $3)
       ORDER BY "expiryDate" NULLS LAST, "batchNumber" FOR UPDATE`,
      [storeId, itemId, batch || null],
    );
    let left = qty;
    const out: Row[] = [];
    for (const r of rows) {
      if (left <= 0) break;
      const n = Math.min(left, r.qty);
      out.push({ ...r, qty: n });
      left -= n;
    }
    if (left > 0) throw new BadRequestException('الرصيد مش كفاية لواحد من الأصناف');
    return out;
  }
}