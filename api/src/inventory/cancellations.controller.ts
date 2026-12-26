import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { PACKAGES, syncExtras } from './sync-extras';

export class ReasonDto {
  @IsString() @MinLength(3) @MaxLength(300) reason: string;
}
type U = { user: { email: string } };
interface Charge {
  id: string; kind: string; patientId: string; visitId: string | null; admissionId: string | null; companyId: string | null;
  category: string; qty: number; unitPrice: string; status: string; invoiceId: string | null; parentId: string | null;
  receiptId: string | null; refundReceiptId: string | null; labOrderId: string | null; radOrderId: string | null;
}

@Controller('cancellations')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles(Role.Admin, Role.Receptionist)
export class CancellationsController {
  constructor(private db: DataSource) {}

  // البنود الملغية، والبنود الخارجية المدفوعة اللي ينفع تترد
  @Get()
  @Roles(Role.Admin, Role.Receptionist)
  async list() {
    const select = `SELECT c."id", c."description", c."qty", c."kind", c."status", c."cancelReason", c."cancelledBy", c."refundReceiptId", p."fullName", p."mrn",
        (SELECT COALESCE(sum(x."qty" * x."unitPrice"), 0) FROM "patient_charges" x WHERE x."id" = c."id" OR x."parentId" = c."id") AS "amount"
      FROM "patient_charges" c JOIN "patients" p ON p."id" = c."patientId" WHERE c."parentId" IS NULL AND c."invoiceId" IS NULL`;
    const [cancelled, paid, admissions] = await Promise.all([
      this.db.query(`${select} AND c."status" = 'cancelled' ORDER BY COALESCE(c."cancelledAt", c."createdAt") DESC LIMIT 200`),
      this.db.query(`${select} AND c."status" = 'paid' AND c."kind" = 'outpatient' ORDER BY c."paidAt" DESC LIMIT 200`),
      this.db.query(`SELECT a."id", a."admittedAt", p."fullName", p."mrn" FROM "admissions" a JOIN "patients" p ON p."id" = a."patientId"
        WHERE a."dischargedAt" IS NULL ORDER BY a."admittedAt" DESC LIMIT 200`),
    ]);
    return { cancelled, paid, admissions };
  }

  @Post('charges/:id/refund')
  @Roles(Role.Admin, Role.Receptionist)
  refund(@Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto, @Req() req: U) {
    return this.db.transaction(async (m) => {
      const c = await this.lockCharge(m, id);
      if (c.kind !== 'outpatient' || c.status !== 'paid') throw new BadRequestException('الرد للبنود الخارجية المدفوعة بس');
      if (c.invoiceId) throw new BadRequestException('البند نزل في فاتورة، مينفعش يترد من هنا');
      if (c.category === PACKAGES) {
        const [used] = await m.query(
          `SELECT 1 AS "x" FROM "patient_charges" WHERE "packageChargeId" = $1 AND "status" = 'paid' AND "parentId" <> $1 LIMIT 1`, [id]);
        if (used) throw new BadRequestException('رد الخدمات اللي اتحاسبت ضمن الباكدج الأول');
      }
      await this.setOrder(m, 'lab_orders', c.labOrderId, 'ordered', 'cancelled', 'التحليل اتنفذ، مينفعش يترد');
      await this.setOrder(m, 'radiology_orders', c.radOrderId, 'ordered', 'cancelled', 'الأشعة اتنفذت، مينفعش تترد');

      const rows: { qty: number; unitPrice: string }[] = await m.query(
        `SELECT "qty", "unitPrice" FROM "patient_charges" WHERE ("id" = $1 OR "parentId" = $1) AND "status" = 'paid' FOR UPDATE`, [id]);
      const cents = rows.reduce((s, r) => s + r.qty * Math.round(Number(r.unitPrice) * 100), 0);
      if (cents < 0 || (cents > 0 && !c.receiptId)) throw new BadRequestException('مبلغ الرد مش مظبوط، راجع البند');

      let receipt: { id: string; number: string; amount: string } | null = null;
      if (cents > 0) {
        const [seq] = await m.query(`SELECT nextval('receipt_seq') AS "n"`);
        [receipt] = await m.query(
          `INSERT INTO "receipts" ("number", "kind", "patientId", "amount", "createdBy") VALUES ($1, 'refund', $2, $3, $4) RETURNING "id", "number", "amount"`,
          [`RC-${String(seq.n).padStart(8, '0')}`, c.patientId, cents / 100, req.user.email]);
      }
      await m.query(
        `UPDATE "patient_charges" SET "status" = 'cancelled', "cancelReason" = $2, "cancelledBy" = $3, "cancelledAt" = now(), "refundReceiptId" = $4
         WHERE ("id" = $1 OR "parentId" = $1) AND "status" = 'paid'`,
        [id, d.reason, req.user.email, receipt?.id ?? null]);
      // البند اللي مترد من غير فلوس ميترجعش برضه
      if (!receipt) await m.query('UPDATE "patient_charges" SET "refundReceiptId" = "id" WHERE "id" = $1 OR "parentId" = $1', [id]);
      await syncExtras(m, c.visitId!);
      return { number: receipt?.number ?? null, amount: receipt?.amount ?? '0' };
    });
  }

  @Post('charges/:id/restore')
  @Roles(Role.Admin, Role.Receptionist)
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.db.transaction(async (m) => {
      const c = await this.lockCharge(m, id);
      if (c.status !== 'cancelled') throw new BadRequestException('البند مش ملغي');
      if (c.refundReceiptId) throw new BadRequestException('البند اتردت فلوسه، ضيفه من جديد');
      if (c.invoiceId) throw new BadRequestException('البند نزل في فاتورة');
      if (c.admissionId) {
        const [a] = await m.query('SELECT "dischargedAt" FROM "admissions" WHERE "id" = $1 FOR UPDATE', [c.admissionId]);
        if (!a || a.dischargedAt) throw new BadRequestException('المريض خرج أو الدخول اتلغى');
      } else {
        const [v] = await m.query('SELECT "companyId" FROM "visits" WHERE "id" = $1 FOR UPDATE', [c.visitId]);
        if (!v || v.companyId !== c.companyId) throw new BadRequestException('الدافع اتغير، ضيف الخدمة من جديد');
      }
      await this.setOrder(m, 'lab_orders', c.labOrderId, 'cancelled', 'ordered', 'طلب المعمل مينفعش يرجع');
      await this.setOrder(m, 'radiology_orders', c.radOrderId, 'cancelled', 'ordered', 'طلب الأشعة مينفعش يرجع');
      await m.query(`UPDATE "patient_charges" SET "status" = 'unpaid', "cancelReason" = NULL, "cancelledBy" = NULL, "cancelledAt" = NULL WHERE "id" = $1`, [id]);
      await syncExtras(m, (c.visitId ?? c.admissionId)!);
      return { ok: true };
    });
  }

  // إلغاء دخول اتسجل غلط أو عملية اتلغت: لازم ميكونش عليه بنود أو منصرف أو فلوس
  @Post('admissions/:id/cancel')
  @Roles(Role.Admin, Role.Receptionist)
  cancelAdmission(@Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto, @Req() req: U) {
    return this.db.transaction(async (m) => {
      const [a] = await m.query('SELECT "patientId", "bedId", "admittedAt", "dischargedAt" FROM "admissions" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!a) throw new NotFoundException('الدخول غير موجود');
      if (a.dischargedAt) throw new BadRequestException('الدخول ده خلص أو اتلغى');
      const block = async (sql: string, params: unknown[], message: string) => {
        const [r] = await m.query(sql, params);
        if (r) throw new BadRequestException(message);
      };
      await block(`SELECT 1 FROM "patient_charges" WHERE "admissionId" = $1 AND "status" <> 'cancelled' LIMIT 1`, [id], 'الغي الخدمات المحمّلة على المريض الأول');
      await block(`SELECT 1 FROM "patient_orders" o JOIN "patient_order_lines" l ON l."orderId" = o."id"
        WHERE o."admissionId" = $1 AND (o."status" = 'pending' OR l."dispensedQty" - l."returnedQty" > 0) LIMIT 1`, [id], 'فيه طلبات أو منصرف للمريض، الغيها أو رجعها الأول');
      await block(`SELECT 1 FROM "custody_settlements" WHERE "admissionId" = $1 AND "type" = 'consume' AND "status" = 'done' LIMIT 1`, [id], 'فيه مستهلك من العهدة على المريض');
      await block(`SELECT 1 FROM "receipts" WHERE "admissionId" = $1
        HAVING sum(CASE WHEN "kind" = 'refund' THEN -"amount" ELSE "amount" END) <> 0`, [id], 'رد المبلغ اللي تحت الحساب الأول');
      await block(`SELECT 1 FROM "surgeries" WHERE "patientId" = $1 AND "startsAt" >= $2 AND "status" IN ('in_progress', 'completed') LIMIT 1`,
        [a.patientId, a.admittedAt], 'فيه عملية بدأت أو خلصت، مينفعش تلغي الدخول');

      await m.query(`UPDATE "surgeries" SET "status" = 'cancelled' WHERE "patientId" = $1 AND "startsAt" >= $2 AND "status" = 'scheduled'`, [a.patientId, a.admittedAt]);
      await m.query(`UPDATE "beds" SET "status" = 'available' WHERE "id" = $1`, [a.bedId]);
      await m.query(
        `UPDATE "admissions" SET "dischargedAt" = now(), "cancelledAt" = now(), "cancelledBy" = $2, "cancelReason" = $3,
           "operation" = NULL, "segments" = '[]'::jsonb, "accruedCharge" = 0 WHERE "id" = $1`,
        [id, req.user.email, d.reason]);
      return { ok: true };
    });
  }

  private async lockCharge(m: EntityManager, id: string): Promise<Charge> {
    const [c] = await m.query('SELECT * FROM "patient_charges" WHERE "id" = $1 FOR UPDATE', [id]);
    if (!c) throw new NotFoundException('البند مش موجود');
    if (c.parentId) throw new BadRequestException('السطر ده تابع لبند');
    return c;
  }

  private async setOrder(m: EntityManager, table: 'lab_orders' | 'radiology_orders', id: string | null, from: string, to: string, message: string) {
    if (!id) return;
    const [o] = await m.query(`SELECT "status" FROM "${table}" WHERE "id" = $1 FOR UPDATE`, [id]);
    if (o?.status !== from) throw new BadRequestException(message);
    await m.query(`UPDATE "${table}" SET "status" = '${to}' WHERE "id" = $1`, [id]);
  }
}
