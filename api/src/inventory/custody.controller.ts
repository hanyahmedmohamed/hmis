import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { StockService, StoreAction } from './stock.service';

export class CustodyIssueDto {
  @IsUUID() doctorId: string;
  @IsUUID() storeId: string;
  @IsUUID() itemId: string;
  @IsInt() @Min(1) qty: number;
  @IsOptional() @IsString() note?: string;
}
export class CustodyConsumeDto {
  @IsUUID() lineId: string;
  @IsInt() @Min(1) qty: number;
  @IsIn(['outpatient', 'inpatient']) kind: 'outpatient' | 'inpatient';
  @IsUUID() refId: string;
}
export class CustodyReturnDto {
  @IsUUID() lineId: string;
  @IsInt() @Min(1) qty: number;
}
export class CustodyDecisionDto {
  @IsBoolean() approve: boolean;
}
type U = { user: { email: string; role: string } };

const OPEN = 'l."qty" - l."consumedQty" - l."returnedQty" - l."pendingQty"';

@Controller('custody')
@UseGuards(AuthGuard('jwt'))
export class CustodyController {
  constructor(private db: DataSource, private stock: StockService) {}

  @Get()
  async list(@Req() req: U) {
    const admin = req.user.role === 'admin';
    const stores: { id: string; name: string; actions: string[] | null }[] = await this.db.query(
      `SELECT s."id", s."name", p."actions" FROM "stores" s
       LEFT JOIN "store_user_permissions" p ON p."storeId" = s."id" AND p."userId" = (SELECT "id" FROM "users" WHERE "email" = $1)
       WHERE s."isActive" AND ($2::boolean OR p."userId" IS NOT NULL) ORDER BY s."name"`,
      [req.user.email, admin],
    );
    const ids = stores.map((s) => s.id);
    const can = (a: StoreAction) => stores.filter((s) => admin || s.actions?.includes(a)).map((s) => s.id);
    // الطبيب بيشوف عهدته حتى لو ملوش صلاحية على المخزن
    const mine = '(l."storeId" = ANY($1::uuid[]) OR u."email" = $2)';
    const from = `FROM "custody_lines" l JOIN "doctors" d ON d."id" = l."doctorId" JOIN "users" u ON u."id" = d."userId"
       JOIN "inv_items" i ON i."id" = l."itemId" JOIN "stores" s ON s."id" = l."storeId"`;
    const [doctors, stock, lines, settlements, inpatients, outpatients] = await Promise.all([
      this.db.query('SELECT d."id", u."fullName" AS "name" FROM "doctors" d JOIN "users" u ON u."id" = d."userId" WHERE u."isActive" ORDER BY u."fullName"'),
      this.db.query(
        `SELECT b."storeId", b."itemId", i."name", sum(b."qty")::int AS "qty" FROM "stock_balances" b JOIN "inv_items" i ON i."id" = b."itemId"
         WHERE b."storeId" = ANY($1::uuid[]) AND b."qty" > 0 AND (b."expiryDate" IS NULL OR b."expiryDate" >= current_date)
         GROUP BY b."storeId", b."itemId", i."name" ORDER BY i."name"`,
        [can('issue')],
      ),
      this.db.query(
        `SELECT l."id", l."storeId", u."fullName" AS "doctor", i."name" AS "item", s."name" AS "store", l."batchNumber",
           to_char(l."expiryDate", 'YYYY-MM-DD') AS "expiryDate", l."qty", l."consumedQty", l."returnedQty", l."pendingQty",
           ${OPEN} AS "open", l."note", l."createdAt"
         ${from} WHERE ${mine} ORDER BY (${OPEN} > 0 OR l."pendingQty" > 0) DESC, l."createdAt" DESC LIMIT 300`,
        [ids, req.user.email],
      ),
      this.db.query(
        `SELECT t."id", t."type", t."qty", t."status", t."invoiceId", t."createdAt", l."storeId", u."fullName" AS "doctor",
           i."name" AS "item", p."fullName" AS "patient"
         FROM "custody_settlements" t JOIN "custody_lines" l ON l."id" = t."lineId"
           JOIN "doctors" d ON d."id" = l."doctorId" JOIN "users" u ON u."id" = d."userId"
           JOIN "inv_items" i ON i."id" = l."itemId" LEFT JOIN "patients" p ON p."id" = t."patientId"
         WHERE ${mine} ORDER BY (t."status" = 'pending') DESC, t."createdAt" DESC LIMIT 200`,
        [ids, req.user.email],
      ),
      this.db.query(
        `SELECT a."id", p."fullName", p."mrn" FROM "admissions" a JOIN "patients" p ON p."id" = a."patientId"
         WHERE a."dischargedAt" IS NULL ORDER BY a."admittedAt" DESC LIMIT 200`,
      ),
      this.db.query(
        `SELECT v."id", p."fullName", p."mrn" FROM "visits" v JOIN "patients" p ON p."id" = v."patientId"
         WHERE v."createdAt" > now() - interval '7 days' ORDER BY v."createdAt" DESC LIMIT 200`,
      ),
    ]);
    return {
      stores: stores.filter((s) => can('issue').includes(s.id)).map((s) => ({ id: s.id, name: s.name })),
      receiveStores: can('receive'),
      doctors, stock, lines, settlements, inpatients, outpatients,
    };
  }

  // تسليم عهدة: خصم من المخزن بنظام FEFO وسطر عهدة لكل تشغيلة
  @Post()
  async issue(@Body() d: CustodyIssueDto, @Req() req: U) {
    await this.stock.assertAccess(req.user, d.storeId, 'issue');
    await this.db.transaction(async (m) => {
      const [doc] = await m.query('SELECT 1 AS "x" FROM "doctors" WHERE "id" = $1', [d.doctorId]);
      if (!doc) throw new BadRequestException('الطبيب مش موجود');
      const batches: { batchNumber: string; expiryDate: string | null; qty: number }[] = await m.query(
        `SELECT "batchNumber", to_char("expiryDate", 'YYYY-MM-DD') AS "expiryDate", "qty" FROM "stock_balances"
         WHERE "storeId" = $1 AND "itemId" = $2 AND "qty" > 0 AND ("expiryDate" IS NULL OR "expiryDate" >= current_date)
         ORDER BY "stock_balances"."expiryDate" NULLS LAST, "batchNumber" FOR UPDATE`,
        [d.storeId, d.itemId],
      );
      let left = d.qty;
      for (const b of batches) {
        if (left <= 0) break;
        const take = Math.min(left, b.qty);
        const [line] = await m.query(
          `INSERT INTO "custody_lines" ("doctorId", "storeId", "itemId", "batchNumber", "expiryDate", "qty", "note", "createdBy")
           VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8) RETURNING "id"`,
          [d.doctorId, d.storeId, d.itemId, b.batchNumber, b.expiryDate, take, d.note?.trim() || null, req.user.email],
        );
        await this.stock.move(m, { storeId: d.storeId, itemId: d.itemId, qty: -take, type: 'custody_out', batchNumber: b.batchNumber, expiryDate: b.expiryDate, refType: 'custody', refId: line.id, byUser: req.user.email });
        left -= take;
      }
      if (left > 0) throw new BadRequestException('الرصيد مش كفاية (الدفعات المنتهية مش محسوبة)');
    });
    return { ok: true };
  }

  // تسوية باستهلاك على مريض: البند بينزل على حسابه مع المستلزمات
  @Post('consume')
  async consume(@Body() d: CustodyConsumeDto, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const line = await this.lockLine(m, d.lineId, req, d.qty);
      const inpatient = d.kind === 'inpatient';
      const [enc] = await m.query(
        inpatient
          ? 'SELECT "patientId", "dischargedAt" FROM "admissions" WHERE "id" = $1 FOR UPDATE'
          : 'SELECT "patientId" FROM "visits" WHERE "id" = $1 FOR UPDATE',
        [d.refId],
      );
      if (!enc) throw new NotFoundException(inpatient ? 'الحجز مش موجود' : 'الزيارة مش موجودة');
      if (enc.dischargedAt) throw new BadRequestException('المريض اتخرج');
      await m.query(
        `INSERT INTO "custody_settlements" ("lineId", "type", "qty", "status", "patientId", "admissionId", "visitId", "byUser")
         VALUES ($1, 'consume', $2, 'done', $3, $4, $5, $6)`,
        [line.id, d.qty, enc.patientId, inpatient ? d.refId : null, inpatient ? null : d.refId, req.user.email],
      );
      await m.query('UPDATE "custody_lines" SET "consumedQty" = "consumedQty" + $2 WHERE "id" = $1', [line.id, d.qty]);
    });
    return { ok: true };
  }

  // طلب ارتجاع: الرصيد مبيرجعش المخزن إلا بعد موافقة أمين المخزن
  @Post('return')
  async giveBack(@Body() d: CustodyReturnDto, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const line = await this.lockLine(m, d.lineId, req, d.qty);
      await m.query(`INSERT INTO "custody_settlements" ("lineId", "type", "qty", "status", "byUser") VALUES ($1, 'return', $2, 'pending', $3)`, [line.id, d.qty, req.user.email]);
      await m.query('UPDATE "custody_lines" SET "pendingQty" = "pendingQty" + $2 WHERE "id" = $1', [line.id, d.qty]);
    });
    return { ok: true };
  }

  @Patch('return/:id')
  async decide(@Param('id', ParseUUIDPipe) id: string, @Body() d: CustodyDecisionDto, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const [t] = await m.query(`SELECT * FROM "custody_settlements" WHERE "id" = $1 AND "type" = 'return' FOR UPDATE`, [id]);
      if (!t || t.status !== 'pending') throw new BadRequestException('الطلب مش معلق');
      const [l] = await m.query(`SELECT *, to_char("expiryDate", 'YYYY-MM-DD') AS "exp" FROM "custody_lines" WHERE "id" = $1 FOR UPDATE`, [t.lineId]);
      await this.stock.assertAccess(req.user, l.storeId, 'receive', m);
      if (d.approve) {
        await this.stock.move(m, { storeId: l.storeId, itemId: l.itemId, qty: t.qty, type: 'custody_return', batchNumber: l.batchNumber, expiryDate: l.exp, refType: 'custody', refId: l.id, byUser: req.user.email });
      }
      await m.query('UPDATE "custody_lines" SET "pendingQty" = "pendingQty" - $2, "returnedQty" = "returnedQty" + $3 WHERE "id" = $1', [l.id, t.qty, d.approve ? t.qty : 0]);
      await m.query('UPDATE "custody_settlements" SET "status" = $2, "decidedBy" = $3 WHERE "id" = $1', [id, d.approve ? 'done' : 'rejected', req.user.email]);
    });
    return { ok: true };
  }

  // إلغاء استهلاك اتسجل غلط، طالما لسه منزلش في فاتورة
  @Patch('consume/:id/cancel')
  async cancel(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const [t] = await m.query(`SELECT * FROM "custody_settlements" WHERE "id" = $1 AND "type" = 'consume' FOR UPDATE`, [id]);
      if (!t || t.status !== 'done') throw new BadRequestException('البند مش موجود أو ملغي');
      if (t.invoiceId) throw new BadRequestException('البند نزل في فاتورة، مينفعش يتلغي');
      if (t.admissionId) {
        const [a] = await m.query('SELECT "dischargedAt" FROM "admissions" WHERE "id" = $1 FOR UPDATE', [t.admissionId]);
        if (a?.dischargedAt) throw new BadRequestException('المريض اتخرج');
      }
      await this.lockLine(m, t.lineId, req, 0);
      await m.query('UPDATE "custody_lines" SET "consumedQty" = "consumedQty" - $2 WHERE "id" = $1', [t.lineId, t.qty]);
      await m.query(`UPDATE "custody_settlements" SET "status" = 'cancelled', "decidedBy" = $2 WHERE "id" = $1`, [id, req.user.email]);
    });
    return { ok: true };
  }

  // التسوية مسموحة لصاحب العهدة أو لمن له صلاحية صرف على المخزن
  private async lockLine(m: EntityManager, id: string, req: U, qty: number) {
    const [l] = await m.query(
      `SELECT l."id", l."storeId", ${OPEN} AS "open", u."email" AS "doctorEmail"
       FROM "custody_lines" l JOIN "doctors" d ON d."id" = l."doctorId" JOIN "users" u ON u."id" = d."userId"
       WHERE l."id" = $1 FOR UPDATE OF l`,
      [id],
    );
    if (!l) throw new NotFoundException('العهدة مش موجودة');
    if (l.doctorEmail !== req.user.email) {
      try {
        await this.stock.assertAccess(req.user, l.storeId, 'issue', m);
      } catch {
        throw new ForbiddenException('التسوية لصاحب العهدة أو أمين المخزن بس');
      }
    }
    if (qty > l.open) throw new BadRequestException(`المتاح في العهدة ${l.open} بس`);
    return l;
  }
}
