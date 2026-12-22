import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { PricesController } from './prices.controller';

const LAB = 'تحاليل';
const RAD = 'أشعة';
// الأدوية والمستلزمات بتتحمل من أوردرات المخزن، والباكدجات لسه مش مدعومة هنا
const EXCLUDED = ['أدوية', 'مستلزمات', 'باكدجات'];

export class AddChargeDto {
  @IsIn(['outpatient', 'inpatient']) kind: 'outpatient' | 'inpatient';
  @IsUUID() refId: string; // visitId للخارجي، admissionId للداخلي
  @IsUUID() serviceId: string;
  @IsInt() @Min(1) @Max(1000) qty: number;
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
type U = { user: { email: string; role: string } };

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
        `SELECT a."id", p."fullName", p."mrn", a."admittedAt" AS "at", a."companyId", co."name" AS "companyName",
                pl."name" AS "listName", COALESCE(co."isCash", true) AS "isCash"
         FROM "admissions" a JOIN "patients" p ON p."id" = a."patientId" LEFT JOIN "companies" co ON co."id" = a."companyId"
         LEFT JOIN "price_lists" pl ON pl."id" = COALESCE(co."listId", a."listId", (SELECT "id" FROM "price_lists" WHERE "isDefault"))
         WHERE a."dischargedAt" IS NULL ORDER BY a."admittedAt" DESC LIMIT 200`,
      );
    }
    return this.db.query(
      `SELECT v."id", p."fullName", p."mrn", v."createdAt" AS "at", v."complaint", v."companyId", co."name" AS "companyName",
              pl."name" AS "listName", COALESCE(co."isCash", false) AS "isCash"
       FROM "visits" v JOIN "patients" p ON p."id" = v."patientId" LEFT JOIN "companies" co ON co."id" = v."companyId"
       LEFT JOIN "price_lists" pl ON pl."id" = co."listId"
       WHERE v."createdAt" > now() - interval '7 days' ORDER BY v."createdAt" DESC LIMIT 200`,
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
      const [v] = await m.query('SELECT "id" FROM "visits" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!v) throw new NotFoundException('الزيارة مش موجودة');
      const [co] = await m.query('SELECT "isCash" FROM "companies" WHERE "id" = $1', [d.companyId]);
      if (!co) throw new BadRequestException('الشركة مش موجودة');
      const repriced = await this.reprice(m, id, 'outpatient', d.companyId, null, co.isCash);
      await m.query('UPDATE "visits" SET "companyId" = $2 WHERE "id" = $1', [id, d.companyId]);
      return { ok: true, repriced };
    });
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

  @Post()
  @Roles(...STAFF)
  add(@Body() d: AddChargeDto, @Req() req: U) {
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
        `INSERT INTO "patient_charges" ("kind", "patientId", "visitId", "admissionId", "companyId", "serviceId", "category", "description", "qty", "unitPrice", "labOrderId", "radOrderId", "createdBy")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
        [d.kind, c.patientId, c.visitId, c.admissionId, c.companyId, svc.id, svc.category, svc.name, d.qty, unitPrice, labOrderId, radOrderId, req.user.email],
      );
      return row;
    });
  }

  @Patch(':id/cancel')
  @Roles(...STAFF)
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.db.transaction(async (m) => {
      const [c] = await m.query('SELECT * FROM "patient_charges" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!c) throw new NotFoundException('البند مش موجود');
      if (c.status === 'cancelled') throw new BadRequestException('البند ملغي قبل كده');
      if (c.status === 'paid') throw new BadRequestException('البند اتدفع، محتاج مرتجع');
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
      await m.query(`UPDATE "patient_charges" SET "status" = 'cancelled' WHERE "id" = $1`, [id]);
      return { ok: true };
    });
  }

  // تحصيل كاش بإيصال واحد، وبعده طلبات المعمل والأشعة تظهر للقسم
  @Post('pay')
  @Roles(Role.Admin, Role.Receptionist)
  pay(@Body() d: PayChargesDto, @Req() req: U) {
    const ids = [...new Set(d.chargeIds)];
    return this.db.transaction(async (m) => {
      const rows: { id: string; patientId: string; kind: string; companyId: string | null; status: string; qty: number; unitPrice: string; labOrderId: string | null; radOrderId: string | null }[] = await m.query(
        'SELECT * FROM "patient_charges" WHERE "id" = ANY($1::uuid[]) FOR UPDATE',
        [ids],
      );
      if (rows.length !== ids.length) throw new BadRequestException('بند مش موجود');
      if (rows.some((r) => r.status !== 'unpaid')) throw new BadRequestException('فيه بند مدفوع أو ملغي');
      const [credit] = await m.query(
        'SELECT 1 AS "x" FROM "patient_charges" c JOIN "companies" co ON co."id" = c."companyId" WHERE c."id" = ANY($1::uuid[]) AND NOT co."isCash" LIMIT 1',
        [ids],
      );
      if (credit) throw new BadRequestException('بنود الشركات بتتحاسب بفاتورة، مش بإيصال');
      if (rows.some((r) => r.kind !== 'outpatient')) throw new BadRequestException('الداخلي بيتحاسب من تحت الحساب');
      if (new Set(rows.map((r) => r.patientId)).size > 1) throw new BadRequestException('الإيصال لمريض واحد');

      const cents = rows.reduce((s, r) => s + r.qty * Math.round(Number(r.unitPrice) * 100), 0);
      const [seq] = await m.query("SELECT nextval('receipt_seq') AS \"n\"");
      const number = `RC-${String(seq.n).padStart(8, '0')}`;
      const [rc] = await m.query(
        `INSERT INTO "receipts" ("number", "kind", "patientId", "amount", "createdBy") VALUES ($1, 'payment', $2, $3, $4) RETURNING "id", "number", "amount"`,
        [number, rows[0].patientId, cents / 100, req.user.email],
      );
      await m.query(`UPDATE "patient_charges" SET "status" = 'paid', "paidAt" = now(), "receiptId" = $2 WHERE "id" = ANY($1::uuid[])`, [ids, rc.id]);
      await m.query('UPDATE "lab_orders" SET "released" = true WHERE "id" = ANY($1::uuid[])', [rows.map((r) => r.labOrderId).filter(Boolean)]);
      await m.query('UPDATE "radiology_orders" SET "released" = true WHERE "id" = ANY($1::uuid[])', [rows.map((r) => r.radOrderId).filter(Boolean)]);
      return rc;
    });
  }

  // ---------- مساعدات ----------

  // إعادة تسعير بنود الزيارة أو الحجز بشركة جديدة، وطلبات المعمل والأشعة تظهر أو تتخبى حسب نوعها (كاش أو آجل)
  private async reprice(m: EntityManager, refId: string, kind: 'outpatient' | 'inpatient', companyId: string | null, listId: string | null, isCash: boolean): Promise<number> {
    const rows: { id: string; serviceId: string; qty: number; description: string; status: string; labOrderId: string | null; radOrderId: string | null }[] = await m.query(
      `SELECT * FROM "patient_charges" WHERE ("visitId" = $1 OR "admissionId" = $1) AND "status" <> 'cancelled' ORDER BY "createdAt" FOR UPDATE`,
      [refId],
    );
    if (rows.some((r) => r.status === 'paid')) throw new BadRequestException('فيه بنود اتدفعت بإيصال، محتاجة مرتجع قبل تغيير الدافع');
    const released = !isCash || kind === 'inpatient';
    const prices = new PricesController(this.db);
    for (const r of rows) {
      let unit: number;
      try {
        unit = (await prices.quoteBasket([{ serviceId: r.serviceId, qty: r.qty }], companyId ?? undefined, listId ?? undefined)).lines[0].unitPrice;
      } catch (e) {
        throw new BadRequestException(`${r.description}: ${(e as Error).message}`);
      }
      for (const [table, id] of [['lab_orders', r.labOrderId], ['radiology_orders', r.radOrderId]] as const) {
        if (!id) continue;
        if (!released) {
          const [o] = await m.query(`SELECT "status", "released" FROM "${table}" WHERE "id" = $1 FOR UPDATE`, [id]);
          if (o.released && o.status !== 'ordered') throw new BadRequestException(`${r.description}: القسم نفّذ الطلب، مينفعش يرجع كاش`);
        }
        await m.query(`UPDATE "${table}" SET "released" = $2 WHERE "id" = $1`, [id, released]);
      }
      await m.query('UPDATE "patient_charges" SET "companyId" = $2, "unitPrice" = $3 WHERE "id" = $1', [r.id, companyId, unit]);
    }
    return rows.length;
  }

  private async ctx(m: EntityManager, kind: 'outpatient' | 'inpatient', refId: string): Promise<Ctx> {
    if (kind === 'outpatient') {
      const [v] = await m.query(
        'SELECT v."patientId", v."companyId", co."isCash" FROM "visits" v LEFT JOIN "companies" co ON co."id" = v."companyId" WHERE v."id" = $1',
        [refId],
      );
      if (!v) throw new NotFoundException('الزيارة مش موجودة');
      if (!v.companyId) throw new BadRequestException('اختار شركة المريض الأول');
      return { patientId: v.patientId, companyId: v.companyId, listId: null, isCash: v.isCash, visitId: refId, admissionId: null };
    }
    const [a] = await m.query(
      'SELECT a."patientId", a."companyId", a."listId", a."dischargedAt", co."isCash" FROM "admissions" a LEFT JOIN "companies" co ON co."id" = a."companyId" WHERE a."id" = $1',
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
