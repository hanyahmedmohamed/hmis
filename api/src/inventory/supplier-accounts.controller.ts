import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export class PayDto {
  @IsUUID() supplierId: string;
  @IsOptional() @IsUUID() receiptId?: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsOptional() @IsString() note?: string;
}

const INVOICED = `(
  COALESCE((SELECT SUM(o."qty" * o."unitCost") FROM "inv_orders" o WHERE o."supplierId" = s."id" AND o."status" = 'received'), 0)
  + COALESCE((SELECT SUM(l."qty" * l."unitCost") FROM "goods_receipt_lines" l
      JOIN "goods_receipts" g ON g."id" = l."receiptId" AND g."status" = 'approved'
      JOIN "purchase_orders" po ON po."id" = g."orderId" WHERE po."supplierId" = s."id"), 0))`;
const PAID = `COALESCE((SELECT SUM(p."amount") FROM "inv_payments" p WHERE p."supplierId" = s."id"), 0)`;

@Controller('supplier-accounts')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
@RequirePermissions(Permission.AccountsManage)
export class SupplierAccountsController {
  constructor(private db: DataSource) {}

  @Get()
  list() {
    return this.db.query(
      `SELECT s."id", s."name", round(${INVOICED}, 2) AS "invoiced", round(${PAID}, 2) AS "paid", round(${INVOICED} - ${PAID}, 2) AS "balance"
       FROM "inv_suppliers" s ORDER BY s."name"`,
    );
  }

  @Get(':id/statement')
  async statement(@Param('id', ParseUUIDPipe) id: string) {
    const invoices = await this.db.query(
      `SELECT g."id", g."invoiceNo", to_char(g."invoiceDate", 'YYYY-MM-DD') AS "invoiceDate",
        round((SELECT COALESCE(SUM(l."qty" * l."unitCost"), 0) FROM "goods_receipt_lines" l WHERE l."receiptId" = g."id"), 2) AS "total",
        round((SELECT COALESCE(SUM(p."amount"), 0) FROM "inv_payments" p WHERE p."receiptId" = g."id"), 2) AS "paid"
       FROM "goods_receipts" g JOIN "purchase_orders" o ON o."id" = g."orderId"
       WHERE o."supplierId" = $1 AND g."status" = 'approved' ORDER BY g."invoiceDate" DESC`,
      [id],
    );
    const payments = await this.db.query(
      `SELECT p."id", p."amount", p."byUser", p."note", p."createdAt", g."invoiceNo"
       FROM "inv_payments" p LEFT JOIN "goods_receipts" g ON g."id" = p."receiptId"
       WHERE p."supplierId" = $1 ORDER BY p."createdAt" DESC LIMIT 100`,
      [id],
    );
    const oldOrders = await this.db.query(
      `SELECT o."id", to_char(o."createdAt", 'YYYY-MM-DD') AS "date", COALESCE(i."name", d."name") AS "item",
         round(o."qty" * o."unitCost", 2) AS "total"
       FROM "inv_orders" o LEFT JOIN "inv_items" i ON i."id" = o."itemId" LEFT JOIN "drugs" d ON d."id" = o."drugId"
       WHERE o."supplierId" = $1 AND o."status" = 'received' ORDER BY o."createdAt" DESC`,
      [id],
    );
    return { invoices, payments, oldOrders };
  }

  @Post('payments')
  async pay(@Body() d: PayDto, @Req() req: { user: { email: string } }) {
    await this.db.transaction(async (m) => {
      await m.query('SELECT 1 FROM "inv_suppliers" WHERE "id" = $1 FOR UPDATE', [d.supplierId]);
      const [s] = await m.query(`SELECT round(${INVOICED} - ${PAID}, 2) AS "balance" FROM "inv_suppliers" s WHERE s."id" = $1`, [d.supplierId]);
      if (!s) throw new BadRequestException('المورد مش موجود');
      if (d.amount > Number(s.balance)) throw new BadRequestException('المبلغ أكبر من المستحق للمورد');
      if (d.receiptId) {
        const [g] = await m.query(
          `SELECT round((SELECT COALESCE(SUM(l."qty" * l."unitCost"), 0) FROM "goods_receipt_lines" l WHERE l."receiptId" = g."id")
                 - (SELECT COALESCE(SUM(p."amount"), 0) FROM "inv_payments" p WHERE p."receiptId" = g."id"), 2) AS "left"
           FROM "goods_receipts" g JOIN "purchase_orders" o ON o."id" = g."orderId"
           WHERE g."id" = $1 AND o."supplierId" = $2 AND g."status" = 'approved'`,
          [d.receiptId, d.supplierId],
        );
        if (!g) throw new BadRequestException('الفاتورة دي مش للمورد ده أو مش معتمدة');
        if (d.amount > Number(g.left)) throw new BadRequestException('المبلغ أكبر من المتبقي على الفاتورة');
      }
      await m.query('INSERT INTO "inv_payments" ("supplierId", "amount", "byUser", "receiptId", "note") VALUES ($1, $2, $3, $4, $5)', [d.supplierId, d.amount, req.user.email, d.receiptId ?? null, d.note ?? null]);
    });
    return { ok: true };
  }
}