import { BadRequestException, Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsInt, IsUUID, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { StockService } from './stock.service';

export class PatientReturnDto {
  @IsUUID() lineId: string;
  @IsInt() @Min(1) qty: number;
}

@Controller('stock-extras')
@UseGuards(AuthGuard('jwt'))
export class StockExtrasController {
  constructor(private db: DataSource, private stock: StockService) {}

  // أصناف وصلت لحد الطلب
  @Get('suggested')
  suggested() {
    return this.db.query('SELECT "id", "name", "unit", "qty", "minQty" FROM "inv_items" WHERE "isActive" AND "minQty" > 0 AND "qty" <= "minQty" ORDER BY "name"');
  }

  // المنصرف للمرضى المحجوزين ولسه منزلش في فاتورة
  @Get('returnable')
  returnable() {
    return this.db.query(
      `SELECT l."id", p."fullName", p."mrn", i."name" AS "item", l."dispensedQty" - l."returnedQty" - l."invoicedQty" AS "qty"
       FROM "patient_order_lines" l JOIN "patient_orders" o ON o."id" = l."orderId" JOIN "admissions" a ON a."id" = o."admissionId"
       JOIN "patients" p ON p."id" = o."patientId" JOIN "inv_items" i ON i."id" = l."itemId"
       WHERE a."dischargedAt" IS NULL AND l."dispensedQty" - l."returnedQty" - l."invoicedQty" > 0 ORDER BY p."fullName", i."name"`,
    );
  }

  // المرتجع بيرجع لنفس المخزن ونفس التشغيلة اللي اتصرف منها
  @Post('patient-return')
  patientReturn(@Body() d: PatientReturnDto, @Req() req: { user: { email: string; role: string } }) {
    return this.db.transaction(async (m) => {
      // قفل الدخول الأول (نفس ترتيب الصرف والخروج)
      const [a] = await m.query(
        `SELECT a."dischargedAt" FROM "patient_order_lines" l JOIN "patient_orders" o ON o."id" = l."orderId"
         JOIN "admissions" a ON a."id" = o."admissionId" WHERE l."id" = $1 FOR UPDATE OF a`,
        [d.lineId],
      );
      if (!a || a.dischargedAt) throw new BadRequestException('المرتجع للمرضى المحجوزين بس');
      const [l] = await m.query('SELECT * FROM "patient_order_lines" WHERE "id" = $1 FOR UPDATE', [d.lineId]);
      if (d.qty > l.dispensedQty - l.returnedQty - l.invoicedQty) throw new BadRequestException('الكمية أكبر من اللي ينفع يرتجع');

      const batches: { storeId: string; batchNumber: string; expiryDate: string | null; out: number }[] = await m.query(
        `SELECT "storeId", "batchNumber", max("expiryDate")::text AS "expiryDate", (-sum("qty"))::int AS "out"
         FROM "stock_movements" WHERE "refType" = 'patient_order' AND "refId" = $1 AND "itemId" = $2
         GROUP BY "storeId", "batchNumber" HAVING sum("qty") < 0`,
        [l.orderId, l.itemId],
      );
      let left = d.qty;
      for (const b of batches) {
        if (left <= 0) break;
        await this.stock.assertAccess(req.user, b.storeId, 'issue');
        const qty = Math.min(left, b.out);
        await this.stock.move(m, { storeId: b.storeId, itemId: l.itemId, qty, type: 'return_in', batchNumber: b.batchNumber, expiryDate: b.expiryDate, refType: 'patient_order', refId: l.orderId, note: 'مرتجع مريض', byUser: req.user.email });
        left -= qty;
      }
      if (left > 0) throw new BadRequestException('مش لاقي حركة الصرف الأصلية');
      await m.query('UPDATE "patient_order_lines" SET "returnedQty" = "returnedQty" + $2 WHERE "id" = $1', [d.lineId, d.qty]);
      return { ok: true };
    });
  }
}
