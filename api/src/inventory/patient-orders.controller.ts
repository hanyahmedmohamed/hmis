import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { StockService } from './stock.service';

export class OLineDto {
  @IsUUID() itemId: string;
  @IsInt() @Min(1) qty: number;
  @IsOptional() @IsString() instructions?: string;
}
export class POrderDto {
  @IsIn(['outpatient', 'inpatient']) kind: 'outpatient' | 'inpatient';
  @IsUUID() refId: string; // visitId للخارجي، admissionId للداخلي
  @IsOptional() @IsString() note?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => OLineDto) lines: OLineDto[];
}
export class DispLineDto {
  @IsUUID() lineId: string;
  @IsInt() @Min(0) qty: number;
}
export class DispenseDto {
  @IsUUID() storeId: string;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => DispLineDto) lines: DispLineDto[];
}
export class DirectDto extends POrderDto {
  @IsUUID() storeId: string;
}
type U = { user: { email: string; role: string } };

@Controller('patient-orders')
@UseGuards(AuthGuard('jwt'))
export class PatientOrdersController {
  constructor(private db: DataSource, private stock: StockService) {}

  @Get('options')
  async options(@Req() req: U) {
    const admin = req.user.role === 'admin';
    const [stores, items, visits, admissions, balances] = await Promise.all([
      this.db.query('SELECT "id", "name", "kind" FROM "stores" WHERE "isActive" ORDER BY "isMain" DESC, "name"'),
      this.db.query('SELECT "id", "name", "unit" FROM "inv_items" WHERE "isActive" ORDER BY "name"'),
      this.db.query(
        `SELECT v."id", v."type", v."complaint", p."fullName", p."mrn" FROM "visits" v JOIN "patients" p ON p."id" = v."patientId"
         WHERE v."status" = 'waiting' ORDER BY v."createdAt" DESC LIMIT 200`,
      ),
      this.db.query(
        `SELECT a."id", p."fullName", p."mrn", concat_ws(' / ', f."name", r."name") AS "ward", b."number" AS "bed"
         FROM "admissions" a JOIN "patients" p ON p."id" = a."patientId" JOIN "beds" b ON b."id" = a."bedId" LEFT JOIN "rooms" r ON r."id" = b."roomId" LEFT JOIN "floors" f ON f."id" = r."floorId"
         WHERE a."dischargedAt" IS NULL ORDER BY f."name", r."name", b."number"`,
      ),
      // الرصيد الصالح للصرف لكل صنف في كل مخزن
      this.db.query(
        `SELECT "storeId", "itemId", sum("qty")::int AS "qty" FROM "stock_balances"
         WHERE "qty" > 0 AND ("expiryDate" IS NULL OR "expiryDate" >= current_date) GROUP BY 1, 2`,
      ),
    ]);
    const mine: { storeId: string }[] = admin
      ? []
      : await this.db.query(
          `SELECT p."storeId" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1 AND 'issue' = ANY(p."actions")`,
          [req.user.email],
        );
    const issueStoreIds = admin ? stores.map((s: { id: string }) => s.id) : mine.map((x) => x.storeId);
    return { stores, items, visits, admissions, issueStoreIds, balances };
  }

   @Get()
  list(@Query('kind') kind?: string, @Query('open') open?: string) {
    return this.db.query(
      `SELECT o.*, p."fullName", p."mrn", v."complaint", concat_ws(' / ', f."name", r."name") AS "ward", b."number" AS "bed",
        (SELECT json_agg(json_build_object('id', l."id", 'itemId', l."itemId", 'item', i."name", 'qty', l."qty", 'dispensedQty', l."dispensedQty", 'instructions', l."instructions") ORDER BY i."name")
           FROM "patient_order_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE l."orderId" = o."id") AS "lines"
       FROM "patient_orders" o
       JOIN "patients" p ON p."id" = o."patientId"
       LEFT JOIN "visits" v ON v."id" = o."visitId"
       LEFT JOIN "admissions" a ON a."id" = o."admissionId"
       LEFT JOIN "beds" b ON b."id" = a."bedId" LEFT JOIN "rooms" r ON r."id" = b."roomId" LEFT JOIN "floors" f ON f."id" = r."floorId"
       WHERE ($1::text IS NULL OR o."kind" = $1)
         AND (NOT $2::boolean OR o."status" IN ('pending', 'partial'))
       ORDER BY (o."status" IN ('pending', 'partial')) DESC, o."createdAt" DESC LIMIT 100`,
      [kind === 'inpatient' || kind === 'outpatient' ? kind : null, open === '1'],
    );
  }

  // أوردر جديد للمريض (بدون صرف)
  @Post()
  async create(@Body() d: POrderDto, @Req() req: U) {
    return this.db.transaction(async (m) => ({ id: await this.insert(m, d, req.user.email) }));
  }

  // صرف جزئي من مخزن أو صيدلية
  @Post(':id/dispense')
  async dispense(@Param('id', ParseUUIDPipe) id: string, @Body() d: DispenseDto, @Req() req: U) {
    await this.stock.assertAccess(req.user, d.storeId, 'issue');
    await this.db.transaction(async (m) => {
      await this.assertNotDischarged(m, id);
      const [o] = await m.query('SELECT * FROM "patient_orders" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!o) throw new BadRequestException('الأوردر مش موجود');
      if (o.status !== 'pending' && o.status !== 'partial') throw new BadRequestException('الأوردر ده مش مستني صرف');
      await this.dispenseLines(m, o, d.storeId, d.lines, req.user.email);
    });
    return { ok: true };
  }

  // صرف مباشر: أوردر + صرف كامل في خطوة واحدة
  @Post('direct')
  async direct(@Body() d: DirectDto, @Req() req: U) {
    await this.stock.assertAccess(req.user, d.storeId, 'issue');
    await this.db.transaction(async (m) => {
      const id = await this.insert(m, d, req.user.email);
      await this.assertNotDischarged(m, id);
      const [o] = await m.query('SELECT * FROM "patient_orders" WHERE "id" = $1', [id]);
      const lines: { id: string; qty: number }[] = await m.query('SELECT "id", "qty" FROM "patient_order_lines" WHERE "orderId" = $1', [id]);
      await this.dispenseLines(m, o, d.storeId, lines.map((l) => ({ lineId: l.id, qty: l.qty })), req.user.email);
    });
    return { ok: true };
  }

  @Patch(':id/cancel')
  async cancel(@Param('id', ParseUUIDPipe) id: string) {
    const rows = await this.db.query(`UPDATE "patient_orders" SET "status" = 'cancelled' WHERE "id" = $1 AND "status" = 'pending' RETURNING "id"`, [id]);
    if (!rows.length) throw new BadRequestException('مينفعش تلغي أوردر اتصرف منه جزء أو خلص');
    return { ok: true };
  }

  // بعد الخروج الفاتورة اتقفلت. القفل على الدخول بيمنع صرف وخروج في نفس اللحظة
  private async assertNotDischarged(m: EntityManager, orderId: string) {
    const [a] = await m.query(
      'SELECT a."dischargedAt" FROM "patient_orders" o JOIN "admissions" a ON a."id" = o."admissionId" WHERE o."id" = $1 FOR UPDATE OF a',
      [orderId],
    );
    if (a?.dischargedAt) throw new BadRequestException('المريض خرج، مينفعش تصرف على الدخول ده');
  }

  private async insert(m: EntityManager, d: POrderDto, by: string): Promise<string> {
    let patientId: string;
    let visitId: string | null = null;
    let admissionId: string | null = null;
    if (d.kind === 'outpatient') {
      const [v] = await m.query(`SELECT "patientId" FROM "visits" WHERE "id" = $1 AND "status" = 'waiting'`, [d.refId]);
      if (!v) throw new BadRequestException('الزيارة مقفولة أو مش موجودة');
      patientId = v.patientId; visitId = d.refId;
    } else {
      const [a] = await m.query('SELECT "patientId" FROM "admissions" WHERE "id" = $1 AND "dischargedAt" IS NULL', [d.refId]);
      if (!a) throw new BadRequestException('المريض ده خرج أو الحجز مش موجود');
      patientId = a.patientId; admissionId = d.refId;
    }
    const [o] = await m.query(
      'INSERT INTO "patient_orders" ("kind", "patientId", "visitId", "admissionId", "note", "createdBy") VALUES ($1, $2, $3, $4, $5, $6) RETURNING "id"',
      [d.kind, patientId, visitId, admissionId, d.note ?? null, by],
    );
    for (const l of d.lines) await m.query('INSERT INTO "patient_order_lines" ("orderId", "itemId", "qty", "instructions") VALUES ($1, $2, $3, $4)', [o.id, l.itemId, l.qty, l.instructions ?? null]);
    return o.id as string;
  }

  private async dispenseLines(m: EntityManager, o: { id: string; patientId: string }, storeId: string, only: { lineId: string; qty: number }[], by: string) {
    const [pt] = await m.query('SELECT "fullName" FROM "patients" WHERE "id" = $1', [o.patientId]);
    const lines: { id: string; itemId: string; qty: number; dispensedQty: number }[] = await m.query('SELECT "id", "itemId", "qty", "dispensedQty" FROM "patient_order_lines" WHERE "orderId" = $1 FOR UPDATE', [o.id]);
    let total = 0;
    for (const l of lines) {
      const left = l.qty - l.dispensedQty;
      const want = only.find((x) => x.lineId === l.id)?.qty ?? 0;
      if (want > left) throw new BadRequestException('الكمية أكبر من المتبقي في الأوردر');
      if (want <= 0) continue;
      await this.stock.issueFefo(m, { storeId, itemId: l.itemId, qty: want, type: 'issue', refType: 'patient_order', refId: o.id, note: pt?.fullName, byUser: by });
      await m.query('UPDATE "patient_order_lines" SET "dispensedQty" = "dispensedQty" + $2 WHERE "id" = $1', [l.id, want]);
      total += want;
    }
    if (total <= 0) throw new BadRequestException('اكتب كمية لصنف واحد على الأقل');
    await m.query('INSERT INTO "patient_dispenses" ("orderId", "storeId", "byUser") VALUES ($1, $2, $3)', [o.id, storeId, by]);
    const [c] = await m.query('SELECT bool_and("dispensedQty" >= "qty") AS "done" FROM "patient_order_lines" WHERE "orderId" = $1', [o.id]);
    await m.query('UPDATE "patient_orders" SET "status" = $2 WHERE "id" = $1', [o.id, c.done ? 'dispensed' : 'partial']);
  }
}