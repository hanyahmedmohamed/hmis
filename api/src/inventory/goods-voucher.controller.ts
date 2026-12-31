import { BadRequestException, ForbiddenException, Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, Req, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Min, MinLength, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { StockService } from './stock.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export class VoucherLineDto {
  @IsOptional() @IsUUID() orderLineId?: string;
  @IsOptional() @IsUUID() itemId?: string;
  @IsIn(['small', 'big']) unit: 'small' | 'big';
  @IsInt() @Min(1, { message: 'الكمية مطلوبة' }) qty: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitCost: number;
  @IsOptional() @Matches(DATE) expiryDate?: string;
  @IsOptional() @IsString() batchNumber?: string;
  @IsIn(['unit', 'total']) costType: 'unit' | 'total';
  @IsIn(['value', 'percent']) taxType: 'value' | 'percent';
  @IsNumber() @Min(0) tax: number;
  @IsOptional() @IsNumber() @Min(0) unitPrice?: number;
  @IsOptional() @IsInt() @Min(0) barcodeCount?: number;
  @IsOptional() @IsString() notes?: string;
}
export class VoucherDto {
  @IsOptional() @IsUUID() orderId?: string;
  @IsOptional() @IsUUID() supplierId?: string;
  @IsUUID('all', { message: 'اختار المخزن' }) storeId: string;
  @Matches(DATE, { message: 'التاريخ مطلوب' }) txDate: string;
  @IsString() @MinLength(1, { message: 'رقم الفاتورة مطلوب' }) invoiceNo: string;
  @Matches(DATE, { message: 'تاريخ الفاتورة مطلوب' }) invoiceDate: string;
  @IsNumber() @Min(0) invoiceValue: number;
  @IsNumber() @Min(0) tax: number;
  @IsNumber() @Min(0) vat: number;
  @IsNumber() @Min(0) withholdingTax: number;
  @IsNumber() @Min(0) additionalAmount: number;
  @IsString() @MinLength(1, { message: 'المندوب مطلوب' }) delegate: string;
  @IsString() @MinLength(1, { message: 'المستلم مطلوب' }) receiver: string;
  @IsString() @MinLength(1, { message: 'الوصف مطلوب' }) description: string;
  @IsOptional() @IsString() notes?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => VoucherLineDto) lines: VoucherLineDto[];
}
export class OpeningLineDto {
  @IsUUID() itemId: string;
  @IsInt() @Min(1, { message: 'الكمية مطلوبة' }) qty: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitCost: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) salePrice?: number;
  @IsOptional() @Matches(DATE) expiryDate?: string;
}
export class OpeningDto {
  @IsUUID('all', { message: 'اختار المخزن' }) storeId: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => OpeningLineDto) lines: OpeningLineDto[];
}
type U = { user: { email: string; role: string } };
type File = { originalname: string; mimetype: string; buffer: Buffer };

@Controller('goods-vouchers')
@UseGuards(AuthGuard('jwt'))
export class GoodsVoucherController {
  constructor(private db: DataSource, private stock: StockService) {}

  private async storeIds(user: U['user']): Promise<string[]> {
    const rows: { id: string }[] = user.role === 'admin'
      ? await this.db.query('SELECT "id" FROM "stores" WHERE "isActive"')
      : await this.db.query(`SELECT p."storeId" AS "id" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1 AND 'receive' = ANY(p."actions")`, [user.email]);
    return rows.map((r) => r.id);
  }

  @Get('options')
  async options(@Req() req: U) {
    const ids = await this.storeIds(req.user);
    const [suppliers, items] = await Promise.all([
      this.db.query('SELECT "id", "name" FROM "inv_suppliers" WHERE "isActive" ORDER BY "name"'),
      this.db.query(`SELECT "id", "name" AS "item", "unit", "bigUnit", "conversionFactor" AS "factor", "hasExpiry",
        ("drugId" IS NOT NULL OR COALESCE("itemType", '') = 'drug') AS "isDrug" FROM "inv_items" WHERE "isActive" ORDER BY "name"`),
    ]);
    const [orders, vouchers, me, tiers, stores] = await Promise.all([
      this.db.query(
        `SELECT o."id", o."createdAt", o."storeId", s."name" AS "store", o."supplierId", sp."name" AS "supplier",
           (SELECT json_agg(json_build_object('id', l."id", 'item', i."name", 'unit', i."unit", 'bigUnit', i."bigUnit", 'factor', i."conversionFactor",
              'hasExpiry', i."hasExpiry", 'left', l."qty" - l."receivedQty", 'price', l."unitPrice", 'isDrug', (i."drugId" IS NOT NULL OR COALESCE(i."itemType", '') = 'drug')) ORDER BY i."name")
            FROM "purchase_order_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE l."orderId" = o."id" AND l."qty" > l."receivedQty") AS "lines"
         FROM "purchase_orders" o JOIN "stores" s ON s."id" = o."storeId" JOIN "inv_suppliers" sp ON sp."id" = o."supplierId"
         WHERE o."status" IN ('sent', 'partial') AND cardinality($1::uuid[]) > 0 ORDER BY o."createdAt" DESC`,
        [ids],
      ),
      this.db.query(
        `SELECT g."id", g."txNo", g."invoiceNo", g."status", g."attachmentName", sp."name" AS "supplier", s."name" AS "store"
         FROM "goods_receipts" g JOIN "purchase_orders" o ON o."id" = g."orderId" JOIN "stores" s ON s."id" = COALESCE(g."storeId", o."storeId") JOIN "inv_suppliers" sp ON sp."id" = o."supplierId"
         WHERE g."txDate" IS NOT NULL AND COALESCE(g."storeId", o."storeId") = ANY($1::uuid[]) ORDER BY g."txNo" DESC LIMIT 50`,
        [ids],
      ),
      this.db.query('SELECT "fullName" FROM "users" WHERE "email" = $1', [req.user.email]),
      this.db.query('SELECT "fromCost", "toCost", "pct", "kind" FROM "pricing_tiers" ORDER BY "fromCost"'),
      this.db.query('SELECT "id", "name" FROM "stores" WHERE "isActive" AND "id" = ANY($1::uuid[]) ORDER BY "isMain" DESC, "name"', [ids]),
    ]);
    return { suppliers, items, orders, vouchers, tiers, stores, receiver: me[0]?.fullName ?? '' };
  }

  // رصيد افتتاحي: بيدخل المخزن على طول، من غير مورد ولا اعتماد حسابات، عشان كده للأدمن بس
  @Post('opening')
  async opening(@Body() d: OpeningDto, @Req() req: U) {
    if (req.user.role !== 'admin') throw new ForbiddenException('الرصيد الافتتاحي للأدمن بس');
    const today = new Date().toISOString().slice(0, 10);
    await this.db.transaction(async (m) => {
      await this.stock.assertAccess(req.user, d.storeId, 'receive', m);
      for (const l of d.lines) {
        const [i] = await m.query(`SELECT "name", "drugId", ("drugId" IS NOT NULL OR COALESCE("itemType", '') = 'drug') AS "isDrug" FROM "inv_items" WHERE "id" = $1 AND "isActive"`, [l.itemId]);
        if (!i) throw new BadRequestException('اختار الصنف');
        if (l.expiryDate && l.expiryDate <= today) throw new BadRequestException(`"${i.name}": تاريخ الصلاحية لازم يكون في المستقبل`);
        let price = l.salePrice;
        if (i.isDrug) {
          if (!price) throw new BadRequestException(`"${i.name}": سعر البيع مطلوب للدواء`);
        } else {
          const [t] = await m.query(`SELECT round(CASE WHEN "kind" = 'markup' THEN $1::numeric * (1 + "pct" / 100) ELSE $1::numeric * "pct" / 100 END, 2) AS "price"
            FROM "pricing_tiers" WHERE "fromCost" <= $1::numeric AND ("toCost" IS NULL OR $1::numeric < "toCost") ORDER BY "fromCost" DESC LIMIT 1`, [l.unitCost]);
          if (!t || !Number(t.price)) throw new BadRequestException(`"${i.name}": مفيش شريحة تسعير للتكلفة ${l.unitCost}`);
          price = Number(t.price);
        }
        await this.stock.move(m, { storeId: d.storeId, itemId: l.itemId, qty: l.qty, type: 'receipt', unitCost: l.unitCost, expiryDate: l.expiryDate ?? null, refType: 'opening', note: 'رصيد افتتاحي', byUser: req.user.email });
        await m.query('UPDATE "inv_items" SET "salePrice" = $2 WHERE "id" = $1', [l.itemId, price]);
        if (i.drugId) await m.query('UPDATE "drugs" SET "salePrice" = $2 WHERE "id" = $1', [i.drugId, price]);
      }
    });
    return { ok: true, count: d.lines.length };
  }

  @Post()
  async create(@Body() d: VoucherDto, @Req() req: U) {
    return this.db.transaction(async (m) => {
      // إضافة مباشرة: بنعمل أمر توريد داخلي من غير طلب شراء، عشان الاعتماد وحساب المورد يفضلوا زي ما هم
      let orderId = d.orderId;
      if (!orderId) {
        if (!d.supplierId) throw new BadRequestException('اختار المورد');
        await this.stock.assertAccess(req.user, d.storeId, 'receive', m);
        const [made] = await m.query('INSERT INTO "purchase_orders" ("supplierId", "storeId", "createdBy") VALUES ($1, $2, $3) RETURNING "id"', [d.supplierId, d.storeId, req.user.email]);
        orderId = made.id as string;
        for (const l of d.lines) {
          const [item] = await m.query('SELECT "conversionFactor" FROM "inv_items" WHERE "id" = $1 AND "isActive"', [l.itemId ?? null]);
          if (!item) throw new BadRequestException('اختار الصنف');
          const factor = l.unit === 'big' ? Number(item.conversionFactor) : 1;
          const unitCost = (l.costType === 'total' ? l.unitCost / l.qty : l.unitCost) / factor;
          const [line] = await m.query('INSERT INTO "purchase_order_lines" ("orderId", "itemId", "qty", "unitPrice") VALUES ($1, $2, $3, $4) RETURNING "id"', [orderId, l.itemId, l.qty * factor, unitCost.toFixed(2)]);
          l.orderLineId = line.id;
        }
      }
      const [o] = await m.query('SELECT * FROM "purchase_orders" WHERE "id" = $1 FOR UPDATE', [orderId]);
      if (!o || !['sent', 'partial'].includes(o.status)) throw new BadRequestException('أمر الشراء مش مفتوح');
      await this.stock.assertAccess(req.user, d.storeId, 'receive', m);
      const today = new Date().toISOString().slice(0, 10);
      const [g] = await m.query(
        `INSERT INTO "goods_receipts" ("orderId", "invoiceNo", "invoiceDate", "receivedBy", "txDate", "invoiceValue", "tax", "vat", "withholdingTax", "additionalAmount", "delegate", "receiver", "description", "notes", "storeId")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING "id", "txNo"`,
        [o.id, d.invoiceNo.trim(), d.invoiceDate, req.user.email, d.txDate, d.invoiceValue, d.tax, d.vat, d.withholdingTax, d.additionalAmount, d.delegate, d.receiver, d.description, d.notes ?? null, d.storeId],
      );
      for (const l of d.lines) {
        const [ol] = await m.query(
          `SELECT ol.*, i."name", i."hasExpiry", i."conversionFactor", (i."drugId" IS NOT NULL OR COALESCE(i."itemType", '') = 'drug') AS "isDrug" FROM "purchase_order_lines" ol JOIN "inv_items" i ON i."id" = ol."itemId"
           WHERE ol."id" = $1 AND ol."orderId" = $2 FOR UPDATE OF ol`,
          [l.orderLineId, o.id],
        );
        if (!ol) throw new BadRequestException('صنف مش في أمر الشراء');
        // الرصيد والتكلفة بيتسجلوا بالوحدة الصغرى
        const factor = l.unit === 'big' ? ol.conversionFactor : 1;
        const qty = l.qty * factor;
        if (qty > ol.qty - ol.receivedQty) throw new BadRequestException(`"${ol.name}": الكمية أكبر من المتبقي في أمر الشراء`);
        if (ol.hasExpiry && !l.expiryDate) throw new BadRequestException(`"${ol.name}": تاريخ الصلاحية مطلوب`);
        if (l.expiryDate && l.expiryDate <= today) throw new BadRequestException(`"${ol.name}": تاريخ الصلاحية لازم يكون في المستقبل`);
        const cost = (l.costType === 'total' ? l.unitCost / l.qty : l.unitCost) / factor;
        // الدوا سعره يدوي، والمستلزم سعره من الشرائح
        if (ol.isDrug && !l.unitPrice) throw new BadRequestException(`"${ol.name}": سعر البيع مطلوب للدواء`);
        if (!ol.isDrug) {
          const [t] = await m.query('SELECT 1 FROM "pricing_tiers" WHERE "fromCost" <= $1::numeric AND ("toCost" IS NULL OR $1::numeric < "toCost")', [cost.toFixed(4)]);
          if (!t) throw new BadRequestException(`"${ol.name}": مفيش شريحة تسعير للتكلفة ${cost.toFixed(2)}`);
        }
        const lineTax = l.taxType === 'percent' ? (cost * qty * l.tax) / 100 : l.tax;
        await m.query('UPDATE "purchase_order_lines" SET "receivedQty" = "receivedQty" + $2 WHERE "id" = $1', [ol.id, qty]);
        await m.query(
          `INSERT INTO "goods_receipt_lines" ("receiptId", "orderLineId", "itemId", "qty", "unitCost", "batchNumber", "expiryDate", "costType", "taxType", "tax", "salePrice", "barcodeCount", "notes")
           VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, $9, $10, $11, $12, $13)`,
          [g.id, ol.id, ol.itemId, qty, cost.toFixed(4), l.batchNumber ?? '', l.expiryDate ?? null, l.costType, l.taxType, lineTax.toFixed(2),
            ol.isDrug ? (l.unitPrice! / factor).toFixed(4) : null, l.barcodeCount ?? 0, l.notes ?? null],
        );
      }
      await m.query(
        `UPDATE "purchase_orders" SET "status" = CASE WHEN NOT EXISTS (SELECT 1 FROM "purchase_order_lines" WHERE "orderId" = $1 AND "receivedQty" < "qty") THEN 'received' ELSE 'partial' END WHERE "id" = $1`,
        [o.id],
      );
      return { id: g.id, txNo: g.txNo };
    });
  }

  private async voucher(id: string, user: U['user']) {
    const [g] = await this.db.query('SELECT g.*, COALESCE(g."storeId", o."storeId") AS "storeId" FROM "goods_receipts" g JOIN "purchase_orders" o ON o."id" = g."orderId" WHERE g."id" = $1', [id]);
    if (!g || !(await this.storeIds(user)).includes(g.storeId)) throw new NotFoundException('الإذن مش موجود');
    return g;
  }

  @Post(':id/attachment')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  async attach(@Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: File, @Req() req: U) {
    await this.voucher(id, req.user);
    if (!file || !['application/pdf', 'image/png', 'image/jpeg'].includes(file.mimetype)) throw new BadRequestException('المرفق لازم PDF أو صورة');
    await this.db.query('UPDATE "goods_receipts" SET "attachment" = $2, "attachmentName" = $3, "attachmentType" = $4 WHERE "id" = $1',
      [id, file.buffer, Buffer.from(file.originalname, 'latin1').toString('utf8'), file.mimetype]);
    return { ok: true };
  }

  @Get(':id/attachment')
  async download(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    const g = await this.voucher(id, req.user);
    if (!g.attachment) throw new NotFoundException('مفيش مرفق');
    return new StreamableFile(g.attachment, { type: g.attachmentType });
  }
}
