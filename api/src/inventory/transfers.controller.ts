import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsUUID, Min, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { StockService } from './stock.service';

export class TransferLineDto {
  @IsUUID() itemId: string;
  @IsInt() @Min(1) qty: number;
}
export class TransferDto {
  @IsUUID() fromStoreId: string;
  @IsUUID() toStoreId: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => TransferLineDto) lines: TransferLineDto[];
}
type U = { user: { email: string; role: string } };

@Controller('transfers')
@UseGuards(AuthGuard('jwt'))
export class TransfersController {
  constructor(private db: DataSource, private stock: StockService) {}

  // التحويلات اللي تخص مخازن المستخدم (الأدمن يشوف الكل)
  @Get()
  list(@Req() req: U) {
    const admin = req.user.role === 'admin';
    return this.db.query(
      `SELECT t.*, f."name" AS "fromStore", s."name" AS "toStore",
        (SELECT json_agg(json_build_object('item', i."name", 'qty', l."qty", 'batch', l."batchNumber"))
           FROM "store_transfer_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE l."transferId" = t."id") AS "lines"
       FROM "store_transfers" t
       JOIN "stores" f ON f."id" = t."fromStoreId" JOIN "stores" s ON s."id" = t."toStoreId"
       WHERE $2::boolean OR t."fromStoreId" IN (SELECT p."storeId" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1)
          OR t."toStoreId" IN (SELECT p."storeId" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1)
       ORDER BY t."createdAt" DESC LIMIT 100`,
      [req.user.email, admin],
    );
  }

  // إرسال: بيخصم من المخزن المرسل (الأقرب انتهاءً الأول)
  @Post()
  async send(@Body() d: TransferDto, @Req() req: U) {
    if (d.fromStoreId === d.toStoreId) throw new BadRequestException('المخزن المرسل والمستلم نفس المخزن');
    await this.stock.assertAccess(req.user, d.fromStoreId, 'transfer');
    return this.db.transaction(async (m) => {
      const [t] = await m.query('INSERT INTO "store_transfers" ("fromStoreId", "toStoreId", "createdBy") VALUES ($1, $2, $3) RETURNING "id"', [d.fromStoreId, d.toStoreId, req.user.email]);
      for (const l of d.lines) {
        let left = l.qty;
        const rows: { batchNumber: string; expiryDate: string | null; qty: number }[] = await m.query(
          `SELECT "batchNumber", to_char("expiryDate", 'YYYY-MM-DD') AS "expiryDate", "qty" FROM "stock_balances"
           WHERE "storeId" = $1 AND "itemId" = $2 AND "qty" > 0 AND ("expiryDate" IS NULL OR "expiryDate" >= current_date)
           ORDER BY "expiryDate" NULLS LAST, "batchNumber" FOR UPDATE`,
          [d.fromStoreId, l.itemId],
        );
        for (const r of rows) {
          if (left <= 0) break;
          const take = Math.min(left, r.qty);
          await this.stock.move(m, { storeId: d.fromStoreId, itemId: l.itemId, qty: -take, type: 'transfer_out', batchNumber: r.batchNumber, expiryDate: r.expiryDate, refType: 'transfer', refId: t.id, byUser: req.user.email });
          await m.query('INSERT INTO "store_transfer_lines" ("transferId", "itemId", "batchNumber", "expiryDate", "qty") VALUES ($1, $2, $3, $4::date, $5)', [t.id, l.itemId, r.batchNumber, r.expiryDate, take]);
          left -= take;
        }
        if (left > 0) throw new BadRequestException('الرصيد مش كفاية لواحد من الأصناف');
      }
      return { id: t.id };
    });
  }

  // استلام: بيضيف للمخزن المستلم
  @Patch(':id/receive')
  async receive(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const [t] = await m.query('SELECT * FROM "store_transfers" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!t || t.status !== 'sent') throw new BadRequestException('التحويل ده مش في الطريق');
      await this.stock.assertAccess(req.user, t.toStoreId, 'receive', m);
      const lines: { itemId: string; batchNumber: string; expiryDate: string | null; qty: number }[] = await m.query(
        `SELECT "itemId", "batchNumber", to_char("expiryDate", 'YYYY-MM-DD') AS "expiryDate", "qty" FROM "store_transfer_lines" WHERE "transferId" = $1`,
        [id],
      );
      for (const l of lines) {
        await this.stock.move(m, { storeId: t.toStoreId, itemId: l.itemId, qty: l.qty, type: 'transfer_in', batchNumber: l.batchNumber, expiryDate: l.expiryDate, refType: 'transfer', refId: id, byUser: req.user.email });
      }
      await m.query(`UPDATE "store_transfers" SET "status" = 'received', "receivedBy" = $2, "receivedAt" = now() WHERE "id" = $1`, [id, req.user.email]);
    });
    return { ok: true };
  }
}