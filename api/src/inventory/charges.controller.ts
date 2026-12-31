import { ForbiddenException, BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsNumber, ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { Permission } from '../users/permission.enum';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { PricesController } from './prices.controller';
import { repriceCharges } from './reprice-charges';
import { rebook } from '../appointments/visit-price';
import { syncExtras } from './sync-extras';
import { companyShares } from '../billing/shares';
import { byLine, printShares, PrintInvoice } from '../billing/print-shares';
import { patientItems } from '../billing/unbilled';
import { insurerShare } from '../billing/insurer';
import { fromCents } from '../common/rules';

const LAB = 'تحاليل';
const RAD = 'أشعة';
// الأدوية والمستلزمات بتتحمل من أوردرات المخزن. الباكدج بيتحمل بسعره، واللي جواه بيتخصم من الخدمات
const EXCLUDED = ['أدوية', 'مستلزمات'];

export class AddChargeDto {
  @IsIn(['outpatient', 'inpatient']) kind: 'outpatient' | 'inpatient';
  @IsUUID() refId: string; // visitId للخارجي، admissionId للداخلي
  @IsUUID() serviceId: string;
  @IsInt() @Min(1) @Max(1000) qty: number;
  @IsOptional() @IsIn(['pct', 'amount']) copayType?: 'pct' | 'amount';
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) copayValue?: number;
}
export class PayChargesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsUUID('all', { each: true }) chargeIds: string[];
}
export class PayerDto {
  @IsUUID() companyId: string;
}

interface Ctx {
  patientId: string;
  companyId: string | null;
  listId: string | null;
  isCash: boolean;
  visitId: string | null;
  admissionId: string | null;
}
type U = { user: { email: string; role: string; permissions?: string[] } };

const canCopay = ({ user }: U) => user.role === Role.Admin || !!user.permissions?.includes('screen.edit-copay');
const assertCopay = (req: U) => { if (!canCopay(req)) throw new ForbiddenException('مالكش صلاحية تعديل التحمّل'); };

// تقدير نوع الأشعة من اسم الخدمة، والأشعة العادية هي الافتراضي
function modalityOf(name: string): 'xray' | 'ct' | 'mri' | 'ultrasound' {
  if (/رنين|mri/i.test(name)) return 'mri';
  if (/مقطعية|ct\b/i.test(name)) return 'ct';
  if (/سونار|موجات|ultra/i.test(name)) return 'ultrasound';
  return 'xray';
}

const STAFF = [Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse] as const;

@Controller('charges')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class ChargesController {
  constructor(private db: DataSource) {}

  // الزيارات (آخر 7 أيام) أو المرضى المحجوزين حالياً
  @Get('encounters')
  @Roles(...STAFF)
  encounters(@Query('kind') kind?: string) {
    if (kind === 'inpatient') {
      return this.db.query(
        `SELECT a."encounterNo", a."billClosedAt", a."id", p."fullName", p."mrn", a."admittedAt" AS "at", a."companyId", co."name" AS "companyName",
                pl."name" AS "listName", COALESCE(co."isCash", true) AS "isCash"
         FROM "admissions" a JOIN "patients" p ON p."id" = a."patientId" LEFT JOIN "companies" co ON co."id" = a."companyId"
         LEFT JOIN "price_lists" pl ON pl."id" = COALESCE(co."listId", a."listId", (SELECT "id" FROM "price_lists" WHERE "isDefault"))
         WHERE a."dischargedAt" IS NULL ORDER BY a."admittedAt" DESC LIMIT 200`,
      );
    }
    return this.db.query(
      `SELECT v."encounterNo", v."billClosedAt", v."id", p."fullName", p."mrn", v."createdAt" AS "at", v."complaint", v."companyId", co."name" AS "companyName",
              pl."name" AS "listName", COALESCE(co."isCash", false) AS "isCash"
       FROM "visits" v JOIN "patients" p ON p."id" = v."patientId" LEFT JOIN "companies" co ON co."id" = v."companyId"
       LEFT JOIN "price_lists" pl ON pl."id" = co."listId"
       WHERE v."createdAt" > now() - interval '7 days' OR v."billClosedAt" > now() - interval '90 days' ORDER BY v."createdAt" DESC LIMIT 200`,
    );
  }

  // مرضى الداخلي اللي خرجوا (لطباعة فاتورتهم بس)
  @Get('discharged')
  @Roles(Role.Admin, Role.Receptionist)
  discharged() {
    return this.db.query(
      `SELECT a."id", p."fullName", p."mrn", a."dischargedAt" AS "at"
       FROM "admissions" a JOIN "patients" p ON p."id" = a."patientId"
       WHERE a."dischargedAt" > now() - interval '90 days' AND a."cancelledAt" IS NULL ORDER BY a."dischargedAt" DESC LIMIT 200`,
    );
  }

  @Get('companies')
  @Roles(...STAFF)
  companies() {
    return this.db.query(
      'SELECT co."id", co."name", pl."name" AS "listName", co."isCash" FROM "companies" co JOIN "price_lists" pl ON pl."id" = co."listId" ORDER BY co."isCash" DESC, co."name"',
    );
  }

  @Get('services')
  @Roles(...STAFF)
  services(@Query('q') q?: string, @Query('category') category?: string) {
    return this.db.query(
      `SELECT "id", "name", "category" FROM "price_list"
       WHERE ($1::text IS NULL OR strpos(lower("name"), lower($1)) > 0) AND ($2::text IS NULL OR "category" = $2)
         AND "category" <> ALL($3::text[]) ORDER BY "category", "name" LIMIT 40`,
      [q?.trim() || null, category || null, EXCLUDED],
    );
  }

  // تغيير شركة الزيارة: البنود غير المدفوعة بتتعاد تسعيرها بقايمة الشركة الجديدة
  @Patch('visit/:id/payer')
  @Roles(...STAFF)
  setPayer(@Param('id', ParseUUIDPipe) id: string, @Body() d: PayerDto) {
    return this.db.transaction(async (m) => {
      const [v] = await m.query('SELECT "id", "companyId", "booking" FROM "visits" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!v) throw new NotFoundException('الزيارة مش موجودة');
      const [co] = await m.query('SELECT "isCash" FROM "companies" WHERE "id" = $1', [d.companyId]);
      if (!co) throw new BadRequestException('الشركة مش موجودة');
      const [paid] = await m.query(`SELECT 1 AS "x" FROM "patient_charges" WHERE "visitId" = $1 AND "status" = 'paid' LIMIT 1`, [id]);
      if (paid) throw new BadRequestException('فيه بنود اتدفعت بإيصال، محتاجة مرتجع قبل تغيير الدافع');
      const repriced = await repriceCharges(this.db, m, id, 'outpatient', d.companyId, co.isCash);
      await m.query('UPDATE "visits" SET "companyId" = $2 WHERE "id" = $1', [id, d.companyId]);
      if (v.companyId !== d.companyId) {
        // النسبة المتعدلة كانت تبع التعاقد القديم
        const b = v.booking;
        const booking = b?.clinicId && b.visitTypeId && !b.chargeId ? await rebook(this.db, b, d.companyId, null) : b && { ...b, companyId: d.companyId, copayPct: null };
        await m.query('UPDATE "visits" SET "copayPct" = NULL, "booking" = $2::jsonb WHERE "id" = $1', [id, booking ? JSON.stringify(booking) : null]);
      }
      return { ok: true, repriced };
    });
  }

  // فاتورة الخارجي: خدمات الآجل وأي أدوية ومستلزمات اتصرفت للزيارة ولسه منزلتش في فاتورة
  @Post('visit/:id/invoice')
  @Roles(Role.Admin, Role.Receptionist)
  invoiceVisit(@Param('id', ParseUUIDPipe) id: string) {
    return this.db.transaction(async (m) => {
      const [v] = await m.query('SELECT v."patientId", v."companyId", (SELECT co."isCash" FROM "companies" co WHERE co."id" = v."companyId") AS "isCash" FROM "visits" v WHERE v."id" = $1 FOR UPDATE', [id]);
      if (!v) throw new NotFoundException('الزيارة مش موجودة');
      const items = await patientItems(m, { visitId: id });
      const lines = [...items.charges, ...items.supplies, ...items.rx];
      if (!lines.length) throw new BadRequestException('مفيش حاجة جديدة تنزل في فاتورة');
      const total = fromCents(lines.reduce((s, l) => s + l.quantity * l.unitCents, 0));
      const [seq] = await m.query(`SELECT nextval('invoice_seq') AS "n"`);
      const number = `INV-${String(seq.n).padStart(8, '0')}`;
      const [inv] = await m.query('INSERT INTO "invoices" ("number", "patientId", "total") VALUES ($1, $2, $3) RETURNING "id"', [number, v.patientId, total]);
      const shares = await companyShares(m, v.companyId, id, lines);
      if (shares) {
        await m.query(
          `UPDATE "invoices" SET "insurerName" = $2, "insurerShare" = $3, "encounterId" = $4, "companyByCategory" = $5::jsonb,
             "status" = CASE WHEN "total" = $3::numeric AND "total" > 0 THEN 'paid' ELSE "status"::text END::invoices_status_enum WHERE "id" = $1`,
          [inv.id, shares.name, fromCents(shares.total), id, JSON.stringify(shares.byCategory)]);
      } else {
        const i = await insurerShare(m, v.patientId, lines.reduce((s, l) => s + l.quantity * l.unitCents, 0));
        if (i.cents) await m.query('UPDATE "invoices" SET "insurerName" = $2, "insurerShare" = $3 WHERE "id" = $1', [inv.id, i.name, fromCents(i.cents)]);
      }
      for (const [n, l] of lines.entries()) {
        await m.query('INSERT INTO "invoice_items" ("invoiceId", "description", "quantity", "unitPrice", "companyShare") VALUES ($1, $2, $3, $4, $5)',
          [inv.id, l.description, l.quantity, fromCents(l.unitCents), shares ? fromCents(shares.company[n]) : null]);
      }
      await items.markBilled(inv.id);
      if (shares) await m.query('UPDATE "invoices" SET "companyByLine" = $2::jsonb WHERE "id" = $1', [inv.id, JSON.stringify(byLine(lines, shares.company))]);
      return { number, total };
    });
  }

  // معاينة تقسيم اللي لسه منزلش في فاتورة
  @Get('visit/:id/shares')
  @Roles(Role.Admin, Role.Receptionist)
  visitShares(@Param('id', ParseUUIDPipe) id: string) {
    return this.db.transaction(async (m) => {
      const [v] = await m.query('SELECT "companyId" FROM "visits" WHERE "id" = $1', [id]);
      if (!v) throw new NotFoundException('الزيارة مش موجودة');
      const items = await patientItems(m, { visitId: id });
      const lines = [...items.charges, ...items.supplies, ...items.rx];
      const s = await companyShares(m, v.companyId, id, lines);
      return {
        company: s?.name ?? null,
        lines: lines.map((l, i) => ({ id: 'id' in l ? l.id : undefined, description: l.description, total: (l.quantity * l.unitCents) / 100, company: (s?.company[i] ?? 0) / 100 })),
      };
    });
  }

  // بيانات طباعة فاتورة الخارجي (إجمالي وتفصيلي): قراءة بس، وبتشمل المدفوع وغير المدفوع
  @Get('visit/:id/statement')
  @Roles(Role.Admin, Role.Receptionist)
  async statement(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    const [head] = await this.db.query(
      `SELECT p."fullName", p."mrn", p."gender", date_part('year', age(p."dob"))::int AS "age", v."type", v."createdAt" AS "admittedAt",
              co."name" AS "companyName", COALESCE(co."isCash", true) AS "isCash", pl."name" AS "listName",
              d."fullName" AS "doctorName", u."fullName" AS "accountant", v."encounterNo", v."billClosedAt"
       FROM "visits" v JOIN "patients" p ON p."id" = v."patientId"
       LEFT JOIN "companies" co ON co."id" = v."companyId" LEFT JOIN "price_lists" pl ON pl."id" = co."listId"
       LEFT JOIN "users" d ON d."email" = v."doctorEmail" LEFT JOIN "users" u ON u."email" = $2
       WHERE v."id" = $1`,
      [id, req.user.email],
    );
    if (!head) throw new NotFoundException('الزيارة مش موجودة');

    // نفس مصادر الفاتورة في billing/unbilled.ts
    const lines = await this.db.query(
      `SELECT COALESCE(NULLIF(cat."nameEn", ''), x."department") AS "department", x."code", x."name", x."date", x."qty", x."unitPrice", x."paid", x."id"
       FROM (
       SELECT c."category" AS "department", s."code", c."description" AS "name", c."createdAt" AS "date", c."qty", c."unitPrice",
              (c."status" = 'paid') AS "paid", c."id" AS "id"
       FROM "patient_charges" c LEFT JOIN "price_list" s ON s."id" = c."serviceId"
       WHERE c."visitId" = $1 AND c."status" <> 'cancelled'
       UNION ALL
       SELECT CASE WHEN i."drugId" IS NULL THEN 'مستلزمات' ELSE 'أدوية' END, i."code", i."name", o."createdAt",
              l."dispensedQty" - l."returnedQty", COALESCE(l."unitPrice", i."salePrice"), false, l."id"
       FROM "patient_order_lines" l JOIN "patient_orders" o ON o."id" = l."orderId" JOIN "inv_items" i ON i."id" = l."itemId"
       WHERE o."visitId" = $1 AND l."dispensedQty" - l."returnedQty" > 0
       UNION ALL
       SELECT CASE WHEN i."drugId" IS NULL THEN 'مستلزمات' ELSE 'أدوية' END, i."code", i."name", s."createdAt",
              s."qty", COALESCE(s."unitPrice", i."salePrice"), false, s."id"
       FROM "custody_settlements" s JOIN "custody_lines" l ON l."id" = s."lineId" JOIN "inv_items" i ON i."id" = l."itemId"
       WHERE s."visitId" = $1 AND s."type" = 'consume' AND s."status" = 'done'
       UNION ALL
       SELECT 'أدوية', NULL, d."name", p."createdAt", it."quantity", COALESCE(it."unitPrice", d."salePrice"), false, it."id"
       FROM "prescriptions" p JOIN "prescription_items" it ON it."prescriptionId" = p."id" JOIN "drugs" d ON d."id" = it."drugId"
       WHERE p."visitId" = $1 AND p."status" = 'dispensed'
       ) x LEFT JOIN "service_categories" cat ON cat."name" = x."department"
       ORDER BY 1, 4`,
      [id],
    );

    const invoices: (PrintInvoice & { number: string; paid: string })[] = await this.db.query(
      `SELECT "number", "paid", "total", "insurerShare", "companyByLine" FROM "invoices" WHERE "status" <> 'void' AND "id" IN (
         SELECT "invoiceId" FROM "patient_charges" WHERE "visitId" = $1
         UNION SELECT "invoiceId" FROM "custody_settlements" WHERE "visitId" = $1
         UNION SELECT "invoiceId" FROM "prescriptions" WHERE "visitId" = $1)`,
      [id],
    );
    const receipts: { number: string }[] = await this.db.query(
      'SELECT "number" FROM "receipts" WHERE "id" IN (SELECT "receiptId" FROM "patient_charges" WHERE "visitId" = $1) ORDER BY "number"',
      [id],
    );
    const live = await this.db.transaction(async (m) => {
      const [v] = await m.query('SELECT "companyId" FROM "visits" WHERE "id" = $1', [id]);
      const items = await patientItems(m, { visitId: id });
      const open = [...items.charges, ...items.supplies, ...items.rx];
      const s = await companyShares(m, v.companyId, id, open);
      return s ? byLine(open, s.company) : {};
    });
    return {
      ...head,
      lines: printShares(lines, invoices, live),
      numbers: [...invoices, ...receipts].map((x) => x.number),
      invoicePaid: invoices.reduce((s, x) => s + Number(x.paid), 0),
    };
  }

  @Get()
  @Roles(...STAFF)
  list(@Query('refId', new ParseUUIDPipe()) refId: string) {
    return this.db.query(
      `SELECT c.*, COALESCE(co."isCash", true) AS "isCash", lo."status" AS "labStatus", ro."status" AS "radStatus"
       FROM "patient_charges" c LEFT JOIN "companies" co ON co."id" = c."companyId" LEFT JOIN "lab_orders" lo ON lo."id" = c."labOrderId" LEFT JOIN "radiology_orders" ro ON ro."id" = c."radOrderId"
       WHERE c."visitId" = $1 OR c."admissionId" = $1 ORDER BY c."createdAt"`,
      [refId],
    );
  }

  // الأدوية والمستلزمات المنصرفة (من الأوردرات والعهد والروشتات) عشان تبان في حساب المريض
  @Get('supplies')
  @Roles(...STAFF)
  supplies(@Query('refId', new ParseUUIDPipe()) refId: string) {
    return this.db.query(
      `SELECT x."id", x."category", x."name", x."qty", COALESCE(x."price", 0) AS "unitPrice", x."invoiced" FROM (
         SELECT l."id", CASE WHEN i."drugId" IS NULL THEN 'مستلزمات' ELSE 'أدوية' END AS "category", i."name",
                l."dispensedQty" - l."returnedQty" AS "qty", COALESCE(l."unitPrice", i."salePrice") AS "price",
                (l."invoicedQty" >= l."dispensedQty" - l."returnedQty") AS "invoiced", o."createdAt" AS "at"
         FROM "patient_order_lines" l JOIN "patient_orders" o ON o."id" = l."orderId" JOIN "inv_items" i ON i."id" = l."itemId"
         WHERE (o."visitId" = $1 OR o."admissionId" = $1) AND l."dispensedQty" - l."returnedQty" > 0
         UNION ALL
         SELECT s."id", CASE WHEN i."drugId" IS NULL THEN 'مستلزمات' ELSE 'أدوية' END, i."name", s."qty",
                COALESCE(s."unitPrice", i."salePrice"), s."invoiceId" IS NOT NULL, s."createdAt"
         FROM "custody_settlements" s JOIN "custody_lines" l ON l."id" = s."lineId" JOIN "inv_items" i ON i."id" = l."itemId"
         WHERE (s."visitId" = $1 OR s."admissionId" = $1) AND s."type" = 'consume' AND s."status" = 'done'
         UNION ALL
         SELECT it."id", 'أدوية', d."name", it."quantity", COALESCE(it."unitPrice", d."salePrice"), p."invoiceId" IS NOT NULL, p."createdAt"
         FROM "prescriptions" p JOIN "prescription_items" it ON it."prescriptionId" = p."id" JOIN "drugs" d ON d."id" = it."drugId"
         WHERE p."visitId" = $1 AND p."status" = 'dispensed'
       ) x ORDER BY x."at", x."name"`,
      [refId],
    );
  }

  @Post('bill/:id/close')
  @Roles(Role.Admin, Role.Receptionist)
  closeBill(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    return this.db.transaction(async (m) => {
      const t = await this.billTable(m, id);
      const rows = await m.query(`WITH u AS (UPDATE "${t}" SET "billClosedAt" = now(), "billClosedBy" = $2 WHERE "id" = $1 AND "billClosedAt" IS NULL RETURNING "id") SELECT "id" FROM u`, [id, req.user.email]);
      if (!rows.length) throw new BadRequestException('الفاتورة مقفولة بالفعل');
      await m.query(`INSERT INTO "bill_events" ("refId", "action", "byUser") VALUES ($1, 'close', $2)`, [id, req.user.email]);
      return { ok: true };
    });
  }

  @Post('bill/:id/open')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permission.BillReopen)
  openBill(@Param('id', ParseUUIDPipe) id: string, @Body() d: { reason?: string }, @Req() req: U) {
    const reason = String(d?.reason ?? '').trim().slice(0, 300);
    if (!reason) throw new BadRequestException('اكتب سبب الفتح');
    return this.db.transaction(async (m) => {
      const t = await this.billTable(m, id);
      const [e] = await m.query(`SELECT * FROM "${t}" WHERE "id" = $1 FOR UPDATE`, [id]);
      if (!e.billClosedAt) throw new BadRequestException('الفاتورة مفتوحة أصلاً');
      if (t === 'admissions' && e.dischargedAt) throw new BadRequestException('المريض خرج وفاتورة الخروج صدرت، مينفعش تتفتح');
      await m.query(`UPDATE "${t}" SET "billClosedAt" = NULL, "billClosedBy" = NULL WHERE "id" = $1`, [id]);
      // فاتورة الخارجي اللي صدرت ولسه متحصلش منها حاجة بتتلغي، وبنودها ترجع للتعديل
      if (t === 'visits') {
        const invoices: { id: string; number: string; paid: string }[] = await m.query(
          `SELECT "id", "number", "paid" FROM "invoices" WHERE "status" <> 'void' AND "id" IN (
             SELECT "invoiceId" FROM "patient_charges" WHERE "visitId" = $1
             UNION SELECT "invoiceId" FROM "custody_settlements" WHERE "visitId" = $1
             UNION SELECT "invoiceId" FROM "prescriptions" WHERE "visitId" = $1) FOR UPDATE`, [id]);
        const paid = invoices.find((i) => Number(i.paid) > 0);
        if (paid) throw new BadRequestException(`الفاتورة ${paid.number} اتحصل منها فلوس، محتاجة مرتجع الأول`);
        if (invoices.length) {
          const ids = invoices.map((i) => i.id);
          await m.query(`UPDATE "invoices" SET "status" = 'void' WHERE "id" = ANY($1::uuid[])`, [ids]);
          for (const table of ['patient_charges', 'custody_settlements', 'prescriptions']) {
            await m.query(`UPDATE "${table}" SET "invoiceId" = NULL WHERE "invoiceId" = ANY($1::uuid[])`, [ids]);
          }
          await m.query('UPDATE "patient_order_lines" SET "invoicedQty" = 0 WHERE "orderId" IN (SELECT "id" FROM "patient_orders" WHERE "visitId" = $1)', [id]);
        }
      }
      await m.query(`INSERT INTO "bill_events" ("refId", "action", "reason", "byUser") VALUES ($1, 'open', $2, $3)`, [id, reason, req.user.email]);
      return { ok: true };
    });
  }

  // تعديل كمية خدمة في فاتورة مفتوحة
  @Patch(':id/qty')
  @Roles(...STAFF)
  setQty(@Param('id', ParseUUIDPipe) id: string, @Body() d: { qty?: number }) {
    const qty = Number(d?.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000) throw new BadRequestException('الكمية مش صح');
    return this.db.transaction(async (m) => {
      const [c] = await m.query('SELECT * FROM "patient_charges" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!c) throw new NotFoundException('البند مش موجود');
      if (c.parentId || c.status !== 'unpaid' || c.invoiceId) throw new BadRequestException('البند ده مينفعش يتعدل');
      if (c.labOrderId || c.radOrderId) throw new BadRequestException('التحاليل والأشعة بتتضاف أو تتلغي، مش بتتعدل كميتها');
      await m.query('UPDATE "patient_charges" SET "qty" = $2 WHERE "id" = $1', [id, qty]);
      await syncExtras(m, c.visitId ?? c.admissionId);
      return { ok: true };
    });
  }

  // تعديل تحمّل بند محمّل على المريض. copayType فاضي = يرجع لحساب العقد
  @Patch(':id/copay')
  @Roles(...STAFF)
  setCopay(@Param('id', ParseUUIDPipe) id: string, @Body() d: { copayType?: string | null; copayValue?: number | null }, @Req() req: U) {
    assertCopay(req);
    const type = d?.copayType || null;
    const value = type ? Number(d.copayValue) : null;
    if (type && (!['pct', 'amount'].includes(type) || d.copayValue == null || !(value! >= 0) || (type === 'pct' && value! > 100))) {
      throw new BadRequestException('قيمة التحمّل مش صح');
    }
    return this.db.transaction(async (m) => {
      const [c] = await m.query('SELECT c.*, co."isCash" FROM "patient_charges" c LEFT JOIN "companies" co ON co."id" = c."companyId" WHERE c."id" = $1 FOR UPDATE OF c', [id]);
      if (!c) throw new NotFoundException('البند مش موجود');
      if (c.parentId || c.status !== 'unpaid' || c.invoiceId) throw new BadRequestException('البند ده مينفعش يتعدل');
      if (c.isCash !== false) throw new BadRequestException('التعاقد النقدي مفيهوش تحمّل');
      const ref = c.visitId ?? c.admissionId;
      await this.assertOpen(m, ref);
      await m.query('UPDATE "patient_charges" SET "copayType" = $2, "copayValue" = $3, "copayBy" = $4 WHERE "id" = $1', [id, type, value, type ? req.user.email : null]);
      await this.logCopay(m, ref, `${c.description}: ${c.copayType ?? 'العقد'} ${c.copayValue ?? ''} ← ${type ?? 'العقد'} ${value ?? ''}`, req.user.email);
      return { ok: true };
    });
  }

  @Get('admission/:id/limits')
  @Roles(...STAFF)
  async limits(@Param('id', ParseUUIDPipe) id: string) {
    const [a] = await this.db.query(
      `SELECT a."categoryCopay", a."maxCompanyType", a."maxCompanyValue", a."companyId", co."isCash"
       FROM "admissions" a LEFT JOIN "companies" co ON co."id" = a."companyId" WHERE a."id" = $1`, [id]);
    if (!a) throw new NotFoundException('الحجز مش موجود');
    const [rules, services] = await Promise.all([
      this.db.query('SELECT "category", "type", "value", "maxCompany" FROM "copay_rules" WHERE "companyId" = $1 AND "serviceId" IS NULL', [a.companyId]),
      this.db.query('SELECT DISTINCT "category" FROM "price_list"'),
    ]);
    const categories = [...new Set<string>([...services.map((s: { category: string }) => s.category), 'إقامة', 'أدوية', 'مستلزمات'])].sort();
    return { ...a, credit: a.isCash === false, rules, categories };
  }

  @Patch('admission/:id/limits')
  @Roles(...STAFF)
  setLimits(@Param('id', ParseUUIDPipe) id: string, @Body() d: { maxCompanyType?: string | null; maxCompanyValue?: number | null; categoryCopay?: Record<string, number> }, @Req() req: U) {
    assertCopay(req);
    const type = d?.maxCompanyType || null;
    const value = type ? Number(d.maxCompanyValue) : null;
    if (type && (!['pct', 'amount'].includes(type) || d.maxCompanyValue == null || !(value! >= 0) || (type === 'pct' && value! > 100))) {
      throw new BadRequestException('الحد الأقصى للشركة مش صح');
    }
    const cats = Object.entries(d?.categoryCopay ?? {});
    if (cats.some(([, v]) => typeof v !== 'number' || !(v >= 0 && v <= 100))) throw new BadRequestException('نسبة القسم من 0 إلى 100');
    const byCategory = cats.length ? JSON.stringify(Object.fromEntries(cats)) : null;
    return this.db.transaction(async (m) => {
      const [a] = await m.query('SELECT "dischargedAt", "categoryCopay", "maxCompanyType", "maxCompanyValue" FROM "admissions" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!a) throw new NotFoundException('الحجز مش موجود');
      if (a.dischargedAt) throw new BadRequestException('المريض اتخرج');
      await this.assertOpen(m, id);
      await m.query('UPDATE "admissions" SET "categoryCopay" = $2::jsonb, "maxCompanyType" = $3, "maxCompanyValue" = $4 WHERE "id" = $1', [id, byCategory, type, value]);
      await this.logCopay(m, id, `حد الشركة: ${a.maxCompanyType ?? 'العقد'} ${a.maxCompanyValue ?? ''} ← ${type ?? 'العقد'} ${value ?? ''} | الأقسام: ${JSON.stringify(a.categoryCopay ?? {})} ← ${byCategory ?? '{}'}`, req.user.email);
      return { ok: true };
    });
  }

  private async assertOpen(m: EntityManager, ref: string) {
    const [closed] = await m.query('SELECT 1 AS "x" FROM "visits" WHERE "id" = $1 AND "billClosedAt" IS NOT NULL UNION ALL SELECT 1 FROM "admissions" WHERE "id" = $1 AND "billClosedAt" IS NOT NULL', [ref]);
    if (closed) throw new BadRequestException('الفاتورة مقفولة');
  }

  private logCopay(m: EntityManager, ref: string, text: string, user: string) {
    return m.query(`INSERT INTO "bill_events" ("refId", "action", "reason", "byUser") VALUES ($1, 'copay', $2, $3)`, [ref, text, user]);
  }

  private async billTable(m: EntityManager, id: string): Promise<'visits' | 'admissions'> {
    const [v] = await m.query('SELECT 1 AS "x" FROM "visits" WHERE "id" = $1', [id]);
    if (v) return 'visits';
    const [a] = await m.query('SELECT 1 AS "x" FROM "admissions" WHERE "id" = $1', [id]);
    if (a) return 'admissions';
    throw new NotFoundException('الزيارة مش موجودة');
  }

  @Post()
  @Roles(...STAFF)
  add(@Body() d: AddChargeDto, @Req() req: U) {
    if (d.copayType || d.copayValue !== undefined) {
      assertCopay(req);
      if (!d.copayType || d.copayValue === undefined || (d.copayType === 'pct' && d.copayValue > 100)) throw new BadRequestException('قيمة التحمّل مش صح');
    }
    return this.db.transaction(async (m) => {
      const c = await this.ctx(m, d.kind, d.refId);
      const [svc] = await m.query('SELECT "id", "name", "category" FROM "price_list" WHERE "id" = $1', [d.serviceId]);
      if (!svc) throw new NotFoundException('الخدمة مش موجودة');
      if (EXCLUDED.includes(svc.category)) throw new BadRequestException('الصنف ده بيتحمل من أوردر المخزن، مش من الخدمات');
      const isLab = svc.category === LAB;
      const isRad = svc.category === RAD;
      if ((isLab || isRad) && d.qty !== 1) throw new BadRequestException('التحاليل والأشعة بتتضاف واحدة واحدة');

      const quote = await new PricesController(this.db).quoteBasket([{ serviceId: svc.id, qty: d.qty }], c.companyId ?? undefined, c.listId ?? undefined);
      const unitPrice = quote.lines[0].unitPrice;

      // شركات الآجل والداخلي بيظهروا للقسم علطول، وشركة الكاش الخارجي بعد الدفع
      const released = !c.isCash || d.kind === 'inpatient';
      const labOrderId = isLab ? await this.labOrder(m, c.patientId, svc, released) : null;
      const radOrderId = isRad ? await this.radOrder(m, c.patientId, svc, released) : null;

      const [row] = await m.query(
        `INSERT INTO "patient_charges" ("kind", "patientId", "visitId", "admissionId", "companyId", "serviceId", "category", "description", "qty", "unitPrice", "labOrderId", "radOrderId", "createdBy", "feePct")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *`,
        [d.kind, c.patientId, c.visitId, c.admissionId, c.companyId, svc.id, svc.category, svc.name, d.qty, unitPrice, labOrderId, radOrderId, req.user.email, quote.feeLines[0]?.pct ?? 0],
      );
      if (d.copayType) {
        await m.query('UPDATE "patient_charges" SET "copayType" = $2, "copayValue" = $3, "copayBy" = $4 WHERE "id" = $1', [row.id, d.copayType, d.copayValue, req.user.email]);
      }
      await syncExtras(m, d.refId);
      return row;
    });
  }

  @Patch(':id/cancel')
  @Roles(...STAFF)
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body() d: { reason?: string }, @Req() req: U) {
    return this.db.transaction(async (m) => {
      const [c] = await m.query('SELECT * FROM "patient_charges" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!c) throw new NotFoundException('البند مش موجود');
      if (c.parentId) throw new BadRequestException('السطر ده تابع لبند، بيتلغي مع البند الأصلي');
      if (c.status === 'cancelled') throw new BadRequestException('البند ملغي قبل كده');
      if (c.status === 'paid') throw new BadRequestException('البند اتدفع، محتاج مرتجع');
      if (c.invoiceId) throw new BadRequestException('البند نزل في فاتورة، مينفعش يتلغي');
      if (c.labOrderId) {
        const [o] = await m.query('SELECT "status" FROM "lab_orders" WHERE "id" = $1 FOR UPDATE', [c.labOrderId]);
        if (o.status !== 'ordered') throw new BadRequestException('التحليل اتنفذ، مينفعش يتلغي');
        await m.query(`UPDATE "lab_orders" SET "status" = 'cancelled' WHERE "id" = $1`, [c.labOrderId]);
      }
      if (c.radOrderId) {
        const [o] = await m.query('SELECT "status" FROM "radiology_orders" WHERE "id" = $1 FOR UPDATE', [c.radOrderId]);
        if (o.status !== 'ordered') throw new BadRequestException('الأشعة اتنفذت، مينفعش تتلغي');
        await m.query(`UPDATE "radiology_orders" SET "status" = 'cancelled' WHERE "id" = $1`, [c.radOrderId]);
      }
      await m.query(`UPDATE "patient_charges" SET "status" = 'cancelled', "cancelReason" = $2, "cancelledBy" = $3, "cancelledAt" = now() WHERE "id" = $1`,
        [id, String(d?.reason ?? '').slice(0, 300) || null, req.user.email]);
      await syncExtras(m, c.visitId ?? c.admissionId);
      return { ok: true };
    });
  }

  // تحصيل كاش بإيصال واحد، وبعده طلبات المعمل والأشعة تظهر للقسم
  @Post('pay')
  @Roles(Role.Admin, Role.Receptionist)
  pay(@Body() d: PayChargesDto, @Req() req: U) {
    const ids = [...new Set(d.chargeIds)];
    return this.db.transaction(async (m) => {
      // البند وسطوره التابعة (خدمة طبية وخصم باكدج) بيتدفعوا مع بعض
      const chosen: { id: string; parentId: string | null }[] = await m.query('SELECT "id", "parentId" FROM "patient_charges" WHERE "id" = ANY($1::uuid[])', [ids]);
      if (chosen.length !== ids.length) throw new BadRequestException('بند مش موجود');
      const mains = chosen.map((c) => c.parentId ?? c.id);
      const rows: { packageChargeId: string | null; id: string; patientId: string; kind: string; companyId: string | null; status: string; qty: number; unitPrice: string; labOrderId: string | null; radOrderId: string | null }[] = await m.query(
        `SELECT * FROM "patient_charges" WHERE ("id" = ANY($1::uuid[]) OR "parentId" = ANY($1::uuid[]))
           AND ("status" <> 'cancelled' OR "id" = ANY($2::uuid[])) FOR UPDATE`,
        [mains, ids],
      );
      const all = rows.map((r) => r.id);
      const packs = rows.map((r) => r.packageChargeId).filter((x): x is string => !!x && !all.includes(x));
      if (packs.length) {
        const [open] = await m.query(`SELECT 1 AS "x" FROM "patient_charges" WHERE "id" = ANY($1::uuid[]) AND "status" <> 'paid' LIMIT 1`, [packs]);
        if (open) throw new BadRequestException('فيه خدمة ضمن باكدج لسه متدفعش، ادفعوا مع بعض');
      }
      if (rows.some((r) => r.status !== 'unpaid')) throw new BadRequestException('فيه بند مدفوع أو ملغي');
      const [billed] = await m.query('SELECT 1 AS "x" FROM "patient_charges" WHERE "id" = ANY($1::uuid[]) AND "invoiceId" IS NOT NULL LIMIT 1', [all]);
      if (billed) throw new BadRequestException('فيه بند نزل في فاتورة');
      const [credit] = await m.query(
        'SELECT 1 AS "x" FROM "patient_charges" c JOIN "companies" co ON co."id" = c."companyId" WHERE c."id" = ANY($1::uuid[]) AND NOT co."isCash" LIMIT 1',
        [all],
      );
      if (credit) throw new BadRequestException('بنود الشركات بتتحاسب بفاتورة، مش بإيصال');
      if (rows.some((r) => r.kind !== 'outpatient')) throw new BadRequestException('الداخلي بيتحاسب من تحت الحساب');
      if (new Set(rows.map((r) => r.patientId)).size > 1) throw new BadRequestException('الإيصال لمريض واحد');

      const cents = rows.reduce((s, r) => s + r.qty * Math.round(Number(r.unitPrice) * 100), 0);
      // كله ضمن باكدج مدفوع: مفيش فلوس تتحصل، فمفيش إيصال
      const settle = async (receiptId: string | null) => {
        await m.query(`UPDATE "patient_charges" SET "status" = 'paid', "paidAt" = now(), "receiptId" = $2 WHERE "id" = ANY($1::uuid[])`, [all, receiptId]);
        await m.query('UPDATE "lab_orders" SET "released" = true WHERE "id" = ANY($1::uuid[])', [rows.map((r) => r.labOrderId).filter(Boolean)]);
        await m.query('UPDATE "radiology_orders" SET "released" = true WHERE "id" = ANY($1::uuid[])', [rows.map((r) => r.radOrderId).filter(Boolean)]);
      };
      if (cents === 0) {
        await settle(null);
        return { id: null, number: 'بدون إيصال (ضمن الباكدج)', amount: '0' };
      }
      const [seq] = await m.query("SELECT nextval('receipt_seq') AS \"n\"");
      const number = `RC-${String(seq.n).padStart(8, '0')}`;
      const [rc] = await m.query(
        `INSERT INTO "receipts" ("number", "kind", "patientId", "amount", "createdBy") VALUES ($1, 'payment', $2, $3, $4) RETURNING "id", "number", "amount"`,
        [number, rows[0].patientId, cents / 100, req.user.email],
      );
      await settle(rc.id);
      return rc;
    });
  }

  // ---------- مساعدات ----------

  private async ctx(m: EntityManager, kind: 'outpatient' | 'inpatient', refId: string): Promise<Ctx> {
    if (kind === 'outpatient') {
      const [v] = await m.query(
        'SELECT v."patientId", v."companyId", co."isCash" FROM "visits" v LEFT JOIN "companies" co ON co."id" = v."companyId" WHERE v."id" = $1 FOR UPDATE OF v',
        [refId],
      );
      if (!v) throw new NotFoundException('الزيارة مش موجودة');
      if (!v.companyId) throw new BadRequestException('اختار شركة المريض الأول');
      return { patientId: v.patientId, companyId: v.companyId, listId: null, isCash: v.isCash, visitId: refId, admissionId: null };
    }
    const [a] = await m.query(
      'SELECT a."patientId", a."companyId", a."listId", a."dischargedAt", co."isCash" FROM "admissions" a LEFT JOIN "companies" co ON co."id" = a."companyId" WHERE a."id" = $1 FOR UPDATE OF a',
      [refId],
    );
    if (!a) throw new NotFoundException('الحجز مش موجود');
    if (a.dischargedAt) throw new BadRequestException('المريض اتخرج');
    // حجز قديم من غير شركة = كاش بقايمة الحجز
    return { patientId: a.patientId, companyId: a.companyId, listId: a.listId, isCash: a.companyId ? a.isCash : true, visitId: null, admissionId: refId };
  }

  // التحليل بيتربط بالخدمة: بالـ serviceId، وإلا بنفس الاسم، وإلا بيتعمل جديد والمعمل يضبط له المدى
  private async labOrder(m: EntityManager, patientId: string, svc: { id: string; name: string }, released: boolean) {
    let [t] = await m.query('SELECT "id" FROM "lab_tests" WHERE "serviceId" = $1', [svc.id]);
    if (!t) {
      [t] = await m.query(
        `WITH u AS (UPDATE "lab_tests" SET "serviceId" = $1 WHERE "name" = $2 AND "serviceId" IS NULL RETURNING "id") SELECT "id" FROM u`,
        [svc.id, svc.name],
      );
    }
    if (!t) {
      const [taken] = await m.query('SELECT 1 AS "x" FROM "lab_tests" WHERE "name" = $1', [svc.name]);
      if (taken) throw new BadRequestException('فيه تحليل بنفس الاسم مربوط بخدمة تانية');
      [t] = await m.query('INSERT INTO "lab_tests" ("name", "serviceId") VALUES ($1, $2) RETURNING "id"', [svc.name, svc.id]);
    }
    const [o] = await m.query('INSERT INTO "lab_orders" ("patientId", "released") VALUES ($1, $2) RETURNING "id"', [patientId, released]);
    await m.query('INSERT INTO "lab_order_items" ("orderId", "testId") VALUES ($1, $2)', [o.id, t.id]);
    return o.id as string;
  }

  private async radOrder(m: EntityManager, patientId: string, svc: { id: string; name: string }, released: boolean) {
    const [o] = await m.query(
      'INSERT INTO "radiology_orders" ("modality", "bodyPart", "patientId", "serviceId", "released") VALUES ($1, $2, $3, $4, $5) RETURNING "id"',
      [modalityOf(svc.name), svc.name, patientId, svc.id, released],
    );
    return o.id as string;
  }
}
