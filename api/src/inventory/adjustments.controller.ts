import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Min, MinLength, ValidateNested } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { StockService } from './stock.service';

export class AdjLineDto {
  @IsUUID() itemId: string;
  @IsInt() @Min(1) qty: number;
  @IsOptional() @IsString() batchNumber?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) expiryDate?: string;
}
export class AdjDto {
  @IsUUID() storeId: string;
  @IsIn(['damage', 'expired', 'lost', 'surplus']) kind: 'damage' | 'expired' | 'lost' | 'surplus';
  @IsString() @MinLength(2) reason: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => AdjLineDto) lines: AdjLineDto[];
}
export class StocktakeDto {
  @IsUUID() storeId: string;
}
export class CountLineDto {
  @IsUUID() id: string;
  @IsInt() @Min(0) countedQty: number;
}
export class CountsDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => CountLineDto) lines: CountLineDto[];
}
type U = { user: { email: string; role: string } };
type Row = { batchNumber: string; expiryDate: string | null; qty: number };

@Controller('adjustments')
@UseGuards(AuthGuard('jwt'))
export class AdjustmentsController {
  constructor(private db: DataSource, private stock: StockService) {}

  @Get('options')
  async options(@Req() req: U) {
    const admin = req.user.role === 'admin';
    const [stores, items] = await Promise.all([
      this.db.query('SELECT "id", "name" FROM "stores" WHERE "isActive" ORDER BY "isMain" DESC, "name"'),
      this.db.query('SELECT "id", "name" FROM "inv_items" WHERE "isActive" ORDER BY "name"'),
    ]);
    const mine: { storeId: string; actions: string[] }[] = await this.db.query(
      'SELECT p."storeId", p."actions" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1',
      [req.user.email],
    );
    const has = (a: string): string[] => (admin ? stores.map((s: { id: string }) => s.id) : mine.filter((p) => p.actions.includes(a)).map((p) => p.storeId));
    return { stores, items, countStoreIds: has('count'), approveStoreIds: has('approve') };
  }

  // ---------- التسويات ----------
  @Get()
  list(@Req() req: U) {
    return this.db.query(
      `SELECT a.*, s."name" AS "store",
        (SELECT json_agg(json_build_object('item', i."name", 'qty', l."qty", 'batch', l."batchNumber") ORDER BY i."name")
           FROM "stock_adjustment_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE l."adjustmentId" = a."id") AS "lines"
       FROM "stock_adjustments" a JOIN "stores" s ON s."id" = a."storeId"
       WHERE $2::boolean OR a."createdBy" = $1
          OR a."storeId" IN (SELECT p."storeId" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1)
       ORDER BY a."createdAt" DESC LIMIT 100`,
      [req.user.email, req.user.role === 'admin'],
    );
  }

  @Post()
  async create(@Body() d: AdjDto, @Req() req: U) {
    await this.stock.assertAccess(req.user, d.storeId, 'count');
    return this.db.transaction(async (m) => {
      const [a] = await m.query('INSERT INTO "stock_adjustments" ("storeId", "kind", "reason", "createdBy") VALUES ($1, $2, $3, $4) RETURNING "id"', [d.storeId, d.kind, d.reason.trim(), req.user.email]);
      for (const l of d.lines) {
        await m.query('INSERT INTO "stock_adjustment_lines" ("adjustmentId", "itemId", "qty", "batchNumber", "expiryDate") VALUES ($1, $2, $3, $4, $5::date)', [a.id, l.itemId, l.qty, l.batchNumber ?? '', l.expiryDate ?? null]);
      }
      return { id: a.id };
    });
  }

  @Patch(':id/approve')
  async approve(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const [a] = await m.query('SELECT * FROM "stock_adjustments" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!a || a.status !== 'pending') throw new BadRequestException('التسوية دي مش مستنية اعتماد');
      await this.stock.assertAccess(req.user, a.storeId, 'approve', m);
      const lines: { itemId: string; qty: number; batchNumber: string; expiryDate: string | null }[] = await m.query(
        `SELECT "itemId", "qty", "batchNumber", to_char("expiryDate", 'YYYY-MM-DD') AS "expiryDate" FROM "stock_adjustment_lines" WHERE "adjustmentId" = $1`,
        [id],
      );
      for (const l of lines) {
        if (a.kind === 'surplus') {
          await this.stock.move(m, { storeId: a.storeId, itemId: l.itemId, qty: l.qty, type: 'adjust', batchNumber: l.batchNumber, expiryDate: l.expiryDate, refType: 'stock_adjustment', refId: id, note: a.reason, byUser: req.user.email });
        } else {
          for (const b of await this.take(m, a.storeId, l.itemId, l.qty, l.batchNumber)) {
            await this.stock.move(m, { storeId: a.storeId, itemId: l.itemId, qty: -b.qty, type: 'adjust', batchNumber: b.batchNumber, expiryDate: b.expiryDate, refType: 'stock_adjustment', refId: id, note: a.reason, byUser: req.user.email });
          }
        }
      }
      await m.query(`UPDATE "stock_adjustments" SET "status" = 'approved', "decidedBy" = $2 WHERE "id" = $1`, [id, req.user.email]);
    });
    return { ok: true };
  }

  @Patch(':id/reject')
  async reject(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    const [a] = await this.db.query('SELECT "storeId" FROM "stock_adjustments" WHERE "id" = $1', [id]);
    if (!a) throw new BadRequestException('التسوية مش موجودة');
    await this.stock.assertAccess(req.user, a.storeId, 'approve');
    const rows = await this.db.query(`UPDATE "stock_adjustments" SET "status" = 'rejected', "decidedBy" = $2 WHERE "id" = $1 AND "status" = 'pending' RETURNING "id"`, [id, req.user.email]);
    if (!rows.length) throw new BadRequestException('التسوية دي مش مستنية اعتماد');
    return { ok: true };
  }

  // ---------- الجرد ----------
  @Get('stocktakes/all')
  stocktakes(@Req() req: U) {
    return this.db.query(
      `SELECT t.*, s."name" AS "store",
        (SELECT json_agg(json_build_object('id', l."id", 'item', i."name", 'batch', l."batchNumber", 'expiry', to_char(l."expiryDate", 'YYYY-MM-DD'),
            'systemQty', l."systemQty", 'countedQty', l."countedQty") ORDER BY i."name", l."expiryDate")
           FROM "stocktake_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE l."stocktakeId" = t."id") AS "lines"
       FROM "stocktakes" t JOIN "stores" s ON s."id" = t."storeId"
       WHERE $2::boolean OR t."createdBy" = $1
          OR t."storeId" IN (SELECT p."storeId" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1)
       ORDER BY t."createdAt" DESC LIMIT 30`,
      [req.user.email, req.user.role === 'admin'],
    );
  }

  // بدء جرد: بيصوّر الأرصدة الحالية
  @Post('stocktakes')
  async startCount(@Body() d: StocktakeDto, @Req() req: U) {
    await this.stock.assertAccess(req.user, d.storeId, 'count');
    return this.db.transaction(async (m) => {
      const open = await m.query(`SELECT 1 FROM "stocktakes" WHERE "storeId" = $1 AND "status" IN ('open', 'submitted') FOR UPDATE`, [d.storeId]);
      if (open.length) throw new BadRequestException('في جرد مفتوح للمخزن ده، خلّصه الأول');
      const [t] = await m.query('INSERT INTO "stocktakes" ("storeId", "createdBy") VALUES ($1, $2) RETURNING "id"', [d.storeId, req.user.email]);
      await m.query(
        `INSERT INTO "stocktake_lines" ("stocktakeId", "itemId", "batchNumber", "expiryDate", "systemQty")
         SELECT $1, "itemId", "batchNumber", "expiryDate", "qty" FROM "stock_balances" WHERE "storeId" = $2 AND "qty" > 0`,
        [t.id, d.storeId],
      );
      return { id: t.id };
    });
  }

  @Put('stocktakes/:id/counts')
  async saveCounts(@Param('id', ParseUUIDPipe) id: string, @Body() d: CountsDto, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const [t] = await m.query('SELECT * FROM "stocktakes" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!t || t.status !== 'open') throw new BadRequestException('الجرد ده مش مفتوح للعد');
      await this.stock.assertAccess(req.user, t.storeId, 'count', m);
      for (const l of d.lines) await m.query('UPDATE "stocktake_lines" SET "countedQty" = $3 WHERE "id" = $1 AND "stocktakeId" = $2', [l.id, id, l.countedQty]);
    });
    return { ok: true };
  }

  @Patch('stocktakes/:id/submit')
  async submit(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const [t] = await m.query('SELECT * FROM "stocktakes" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!t || t.status !== 'open') throw new BadRequestException('الجرد ده مش مفتوح');
      await this.stock.assertAccess(req.user, t.storeId, 'count', m);
      const [c] = await m.query('SELECT count(*)::int AS "n" FROM "stocktake_lines" WHERE "stocktakeId" = $1 AND "countedQty" IS NULL', [id]);
      if (c.n) throw new BadRequestException(`لسه ${c.n} سطر ما اتعدّوش`);
      await m.query(`UPDATE "stocktakes" SET "status" = 'submitted' WHERE "id" = $1`, [id]);
    });
    return { ok: true };
  }

  // اعتماد الجرد: بيسوّي الفروق
  @Patch('stocktakes/:id/approve')
  async approveCount(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const [t] = await m.query('SELECT * FROM "stocktakes" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!t || t.status !== 'submitted') throw new BadRequestException('الجرد ده مش مستني اعتماد');
      await this.stock.assertAccess(req.user, t.storeId, 'approve', m);
      const lines: { itemId: string; batchNumber: string; expiryDate: string | null; systemQty: number; countedQty: number }[] = await m.query(
        `SELECT "itemId", "batchNumber", to_char("expiryDate", 'YYYY-MM-DD') AS "expiryDate", "systemQty", "countedQty" FROM "stocktake_lines" WHERE "stocktakeId" = $1 AND "countedQty" <> "systemQty"`,
        [id],
      );
      for (const l of lines) {
        await this.stock.move(m, { storeId: t.storeId, itemId: l.itemId, qty: l.countedQty - l.systemQty, type: 'adjust', batchNumber: l.batchNumber, expiryDate: l.expiryDate, refType: 'stocktake', refId: id, note: 'فرق جرد', byUser: req.user.email });
      }
      await m.query(`UPDATE "stocktakes" SET "status" = 'approved', "decidedBy" = $2 WHERE "id" = $1`, [id, req.user.email]);
    });
    return { ok: true };
  }

  // رفض: يرجع مفتوح لإعادة العد
  @Patch('stocktakes/:id/reject')
  async rejectCount(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    const [t] = await this.db.query('SELECT "storeId" FROM "stocktakes" WHERE "id" = $1', [id]);
    if (!t) throw new BadRequestException('الجرد مش موجود');
    await this.stock.assertAccess(req.user, t.storeId, 'approve');
    const rows = await this.db.query(`UPDATE "stocktakes" SET "status" = 'open', "decidedBy" = $2 WHERE "id" = $1 AND "status" = 'submitted' RETURNING "id"`, [id, req.user.email]);
    if (!rows.length) throw new BadRequestException('الجرد ده مش مستني اعتماد');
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