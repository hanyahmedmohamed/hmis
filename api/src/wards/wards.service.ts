import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import { Invoice, InvoiceItem, InvoiceStatus } from '../billing/invoice.entity';
import { insurerShare } from '../billing/insurer';
import { patientItems } from '../billing/unbilled';
import { PatientsService } from '../patients/patients.service';
import { dayLines, operationSnapshot } from './stay-pricing';
import { coverIncluded } from './stay';
import { AdmitDto } from './dto/admit.dto';
import { Admission, Bed, BedStatus } from './ward.entity';
import { fromCents, toCents } from '../common/rules';
import { DayLine, Segment, stayCharges } from './stay';

@Injectable()
export class WardsService implements OnModuleInit {
  constructor(
    @InjectRepository(Admission) private admissions: Repository<Admission>,
    private patientsService: PatientsService,
    private dataSource: DataSource,
  ) {}

  async onModuleInit() {
    await this.dataSource.query('CREATE SEQUENCE IF NOT EXISTS invoice_seq START 1');
  }

  private dayTotal(lines: DayLine[]) {
    return fromCents(lines.reduce((s, l) => s + l.qty * l.unitCents, 0));
  }

  private async statement(admission: Admission, to: Date, db: EntityManager = this.dataSource.manager) {
    if (!admission.segments?.length) throw new BadRequestException('الدخول ده مالوش بنود إقامة');
    const ops = admission.operation ?? [];
    const op = ops.length > 0;
    const r = stayCharges(admission.segments, to, ops);
    const usage: { label: string; used: string; limit: string }[] = [];
    if (op) {
      // المنصرف للمريض: اللي ليه drugId دوا، والباقي مستلزمات
      const rows: { drug: boolean; amount: string }[] = await db.query(
        `SELECT (i."drugId" IS NOT NULL) AS "drug", sum(x."qty" * COALESCE(x."price", i."salePrice")) AS "amount"
         FROM (
           SELECT l."itemId", l."dispensedQty" - l."returnedQty" AS "qty", l."unitPrice" AS "price"
           FROM "patient_orders" o JOIN "patient_order_lines" l ON l."orderId" = o."id" WHERE o."admissionId" = $1
           UNION ALL
           SELECT c."itemId", s."qty", s."unitPrice" FROM "custody_settlements" s JOIN "custody_lines" c ON c."id" = s."lineId"
           WHERE s."admissionId" = $1 AND s."type" = 'consume' AND s."status" = 'done'
         ) x JOIN "inv_items" i ON i."id" = x."itemId" GROUP BY 1`,
        [admission.id],
      );
      const extra = [];
      for (const [drug, label, key] of [[false, 'مستلزمات', 'suppliesLimit'], [true, 'أدوية', 'drugsLimit']] as const) {
        const used = toCents(rows.find((x) => x.drug === drug)?.amount ?? '0');
        const limit = fromCents(ops.reduce((s, o) => s + toCents(o[key]), 0));
        usage.push({ label, used: fromCents(used), limit });
        if (used > toCents(limit)) extra.push({ description: `${label} زيادة عن حد العملية`, quantity: 1, unitCents: used - toCents(limit) });
      }
      const heads = ops.map((o) => ({ description: `عملية ${o.name}`, quantity: 1, unitCents: o.priceCents }));
      r.lines.unshift(...heads);
      r.lines.push(...extra);
      r.totalCents += [...heads, ...extra].reduce((s, l) => s + l.unitCents, 0);
    }
    const carried = toCents(admission.accruedCharge);
    if (carried) r.lines.unshift({ description: 'إقامة سابقة قبل التحويل', quantity: 1, unitCents: carried });
    // الخدمات المحمّلة على المريض، والأدوية والمستلزمات (في العملية بتتحسب الزيادة عن الحد بس، فوق)
    const items = await patientItems(db, { admissionId: admission.id }, !!admission.dischargedAt);
    const fixed = [...r.lines]; // الإقامة والعملية، من غير الخدمات والمنصرف
    const added = [...coverIncluded(items.charges, ops), ...(op ? [] : items.supplies)];
    r.lines.push(...added);
    r.totalCents += added.reduce((s, l) => s + l.quantity * l.unitCents, 0);
    return { ...r, fixed, usage, totalCents: r.totalCents + carried, markBilled: items.markBilled };
  }

  // الحساب لحد دلوقتي (قبل الخروج)
  async charges(admissionId: string) {
    const admission = await this.admissions.findOne({ where: { id: admissionId } });
    if (!admission) throw new NotFoundException('الدخول غير موجود');
    const r = await this.statement(admission, admission.dischargedAt ?? new Date());
    return {
      days: r.days,
      usage: r.usage,
      lines: r.lines.map((l) => ({ description: l.description, quantity: l.quantity, unitPrice: fromCents(l.unitCents), total: fromCents(l.quantity * l.unitCents) })),
      total: fromCents(r.totalCents),
    };
  }

  // بيانات طباعة فاتورة الداخلي (إجمالي وتفصيلي): قراءة بس
  async printData(admissionId: string, email: string) {
    const admission = await this.admissions.findOne({ where: { id: admissionId } });
    if (!admission) throw new NotFoundException('الدخول غير موجود');
    const out = admission.dischargedAt;
    const st = await this.statement(admission, out ?? new Date());
    const db = this.dataSource;

    const [head] = await db.query(
      `SELECT p."fullName", p."mrn", p."gender", date_part('year', age(p."dob"))::int AS "age", p."id" AS "patientId",
              co."name" AS "companyName", COALESCE(co."isCash", true) AS "isCash", pl."name" AS "listName", u."fullName" AS "accountant"
       FROM "admissions" a JOIN "patients" p ON p."id" = a."patientId" LEFT JOIN "companies" co ON co."id" = a."companyId"
       LEFT JOIN "price_lists" pl ON pl."id" = COALESCE(co."listId", a."listId", (SELECT "id" FROM "price_lists" WHERE "isDefault"))
       LEFT JOIN "users" u ON u."email" = $2
       WHERE a."id" = $1`,
      [admissionId, email],
    );

    // مع العملية المنصرف داخل سعرها، والزيادة عن الحد موجودة في سطور العملية
    const supplyQty = out ? 'l."invoicedQty"' : 'l."dispensedQty" - l."returnedQty"';
    const supplies = admission.operation?.length ? '' : `
       UNION ALL
       SELECT CASE WHEN i."drugId" IS NULL THEN 'مستلزمات' ELSE 'أدوية' END, i."code", i."name", o."createdAt", ${supplyQty}, COALESCE(l."unitPrice", i."salePrice"), NULL::uuid
       FROM "patient_order_lines" l JOIN "patient_orders" o ON o."id" = l."orderId" JOIN "inv_items" i ON i."id" = l."itemId"
       WHERE o."admissionId" = $1 AND ${supplyQty} > 0
       UNION ALL
       SELECT CASE WHEN i."drugId" IS NULL THEN 'مستلزمات' ELSE 'أدوية' END, i."code", i."name", s."createdAt", s."qty", COALESCE(s."unitPrice", i."salePrice"), NULL::uuid
       FROM "custody_settlements" s JOIN "custody_lines" l ON l."id" = s."lineId" JOIN "inv_items" i ON i."id" = l."itemId"
       WHERE s."admissionId" = $1 AND s."type" = 'consume' AND s."status" = 'done'`;
    const items = await db.query(
      `SELECT COALESCE(NULLIF(cat."nameEn", ''), x."department") AS "department", x."code", x."name", x."date", x."qty", x."unitPrice", false AS "paid", x."serviceId"
       FROM (
         SELECT c."category" AS "department", sv."code" AS "code", c."description" AS "name", c."createdAt" AS "date", c."qty" AS "qty", c."unitPrice" AS "unitPrice", c."serviceId" AS "serviceId"
         FROM "patient_charges" c LEFT JOIN "price_list" sv ON sv."id" = c."serviceId"
         WHERE c."admissionId" = $1 AND c."status" = 'unpaid'${supplies}
       ) x LEFT JOIN "service_categories" cat ON cat."name" = x."department"
       ORDER BY 1, 4`,
      [admissionId],
    );

    const fixed = st.fixed.map((l) => ({
      department: l.description.startsWith('عملية ') || l.description.endsWith('زيادة عن حد العملية') ? 'Operations' : 'Accommodation',
      code: null,
      name: l.description,
      date: admission.admittedAt,
      qty: l.quantity,
      unitPrice: fromCents(l.unitCents),
      paid: false,
    }));

    // فاتورة الخروج: مفيش ربط مباشر، فبندور بالمريض والإجمالي بعد وقت الدخول
    const invoices: { number: string; paid: string }[] = out
      ? await db.query(
          `SELECT "number", "paid" FROM "invoices" WHERE "patientId" = $1 AND "total" = $2 AND "status" <> 'void' AND "createdAt" >= $3
           ORDER BY "createdAt" LIMIT 1`,
          [head.patientId, fromCents(st.totalCents), admission.admittedAt],
        )
      : [];

    return {
      ...head,
      inpatient: true,
      type: admission.operation?.length ? `Inpatient - ${admission.operation.map((o) => o.name).join(' + ')}` : 'Inpatient',
      doctorName: null,
      admittedAt: admission.admittedAt,
      dischargedAt: out,
      lines: [...fixed, ...coverIncluded(items.map((i: { qty: number; serviceId: string | null }) => ({ ...i, quantity: Number(i.qty) })), admission.operation ?? []).map((i) => ({ ...i, qty: i.quantity }))],
      numbers: invoices.map((i) => i.number),
      invoicePaid: invoices.reduce((s, i) => s + Number(i.paid), 0),
    };
  }

  // معاينة: المريض هينزل عليه إيه في اليوم قبل ما يدخل
  async quote(bedId: string, companyId: string | null, listId: string | null) {
    const { lines } = await dayLines(this.dataSource, bedId, companyId, listId);
    return {
      lines: lines.map((l) => ({ name: l.name, quantity: l.qty, unitPrice: fromCents(l.unitCents) })),
      total: this.dayTotal(lines),
    };
  }

  // ---------- الدخول ----------

  async admit(dto: AdmitDto) {
    const patient = await this.patientsService.findOne(dto.patientId);
    if (!patient) throw new NotFoundException('المريض غير موجود');

    // لو محددش شركة ولا قايمة، ياخد شركة المريض
    const companyId = dto.companyId ?? (dto.listId ? null : patient.companyId);
    const listId = companyId ? null : (dto.listId ?? null);
    const day = await dayLines(this.dataSource, dto.bedId, companyId, listId);
    const operation = dto.operationId ? await operationSnapshot(this.dataSource, dto.operationId, companyId, listId) : null;

    return this.dataSource.transaction(async (manager) => {
      const bed = await this.lockBed(manager, dto.bedId);
      if (bed.status !== BedStatus.Available) {
        throw new ConflictException('السرير مش متاح');
      }

      const open = await manager.findOne(Admission, {
        where: { patient: { id: patient.id }, dischargedAt: IsNull() },
      });
      if (open) throw new ConflictException('المريض عنده دخول مفتوح بالفعل');

      const now = new Date();

      bed.status = BedStatus.Occupied;
      await manager.save(bed);

      return manager.save(
        manager.create(Admission, {
          patient,
          bed,
          reason: dto.reason ?? null,
          companyId,
          listId,
          operation: operation ? [{ ...operation, addedAt: now.toISOString() }] : null,
          dailyRate: this.dayTotal(day.lines),
          accruedCharge: '0.00',
          segments: [{ from: now.toISOString(), ...day }],
          currentSince: now,
          admittedAt: now,
          dischargedAt: null,
        }),
      );
    });
  }

  // ---------- العمليات ----------

  async addOperation(admissionId: string, serviceId: string) {
    return this.dataSource.transaction(async (manager) => {
      const [a] = await manager.query('SELECT "companyId", "listId", "dischargedAt" FROM "admissions" WHERE "id" = $1 FOR UPDATE', [admissionId]);
      if (!a || a.dischargedAt) throw new BadRequestException('مفيش دخول مفتوح');
      const op = await operationSnapshot(this.dataSource, serviceId, a.companyId, a.listId);
      await manager.query(`UPDATE "admissions" SET "operation" = COALESCE("operation", '[]'::jsonb) || $2::jsonb WHERE "id" = $1`, [admissionId, JSON.stringify([{ ...op, addedAt: new Date().toISOString() }])]);
      return { ok: true };
    });
  }

  async removeOperation(admissionId: string, index: number) {
    await this.dataSource.query('UPDATE "admissions" SET "operation" = "operation" - $2::int WHERE "id" = $1 AND "dischargedAt" IS NULL AND $2::int >= 0', [admissionId, index]);
    return { ok: true };
  }

  // ---------- التحويل ----------

  async transfer(admissionId: string, newBedId: string) {
    const current = await this.admissions.findOne({ where: { id: admissionId } });
    if (!current) throw new NotFoundException('الدخول غير موجود');
    const day = await dayLines(this.dataSource, newBedId, current.companyId, current.listId);

    return this.dataSource.transaction(async (manager) => {
      const admission = await this.lockAdmission(manager, admissionId);
      if (admission.dischargedAt) throw new BadRequestException('الدخول ده خلص بالفعل');
      if (admission.bed.id === newBedId) throw new BadRequestException('المريض على نفس السرير');

      const newBed = await this.lockBed(manager, newBedId);
      if (newBed.status !== BedStatus.Available) throw new ConflictException('السرير الجديد مش متاح');

      const oldBed = await this.lockBed(manager, admission.bed.id);
      oldBed.status = BedStatus.Available;
      await manager.save(oldBed);
      newBed.status = BedStatus.Occupied;
      await manager.save(newBed);

      const now = new Date();
      const segment: Segment = { from: now.toISOString(), ...day };
      admission.segments = [...(admission.segments ?? []), segment];
      admission.bed = await manager.findOneOrFail(Bed, { where: { id: newBedId } });
      admission.dailyRate = this.dayTotal(day.lines);
      admission.currentSince = now;
      return manager.save(admission);
    });
  }

  // ---------- الخروج + فاتورة الإقامة ----------

  async discharge(admissionId: string) {
    return this.dataSource.transaction(async (manager) => {
      const admission = await this.lockAdmission(manager, admissionId);
      if (admission.dischargedAt) {
        throw new BadRequestException('المريض خرج بالفعل');
      }

      const now = new Date();
      const statement = await this.statement(admission, now, manager);

      const bed = await this.lockBed(manager, admission.bed.id);
      bed.status = BedStatus.Available;
      await manager.save(bed);

      admission.dischargedAt = now;
      await manager.save(admission);

      const rows: { nextval: string }[] = await manager.query(
        "SELECT nextval('invoice_seq') AS nextval",
      );
      const number = `INV-${String(rows[0].nextval).padStart(8, '0')}`;

      // التأمين بيتحسب للنقدي بس، الشركات الآجلة بتتحاسب كلها على الشركة
      const [payer] = await manager.query(
        'SELECT co."isCash" FROM "admissions" a LEFT JOIN "companies" co ON co."id" = a."companyId" WHERE a."id" = $1', [admissionId]);
      const insurer = payer?.isCash === false
        ? { name: null, cents: 0 }
        : await insurerShare(manager, admission.patient.id, statement.totalCents);

      const invoice = await manager.save(
        manager.create(Invoice, {
          number,
          patient: admission.patient,
          appointment: null,
          total: fromCents(statement.totalCents),
          insurerName: insurer.name,
          insurerShare: fromCents(insurer.cents),
          paid: '0.00',
          status: InvoiceStatus.Unpaid,
          items: statement.lines.map((l) =>
            manager.create(InvoiceItem, {
              description: l.description,
              quantity: l.quantity,
              unitPrice: fromCents(l.unitCents),
            }),
          ),
        }),
      );

      await statement.markBilled(invoice.id);

      await manager.query('UPDATE "admissions" SET "invoiceId" = $2 WHERE "id" = $1', [admissionId, invoice.id]);

      // خصم تحت الحساب من نصيب المريض
      const balance = await this.depositBalance(manager, admissionId);
      const due = statement.totalCents - insurer.cents;
      const applied = Math.max(0, Math.min(balance, due));
      const status = statement.totalCents > 0 && applied >= due ? InvoiceStatus.Paid
        : applied > 0 ? InvoiceStatus.Partial : InvoiceStatus.Unpaid;
      if (applied > 0) {
        await manager.query(`INSERT INTO "payments" ("invoiceId", "amount", "method") VALUES ($1, $2, 'deposit')`, [invoice.id, fromCents(applied)]);
      }
      await manager.query('UPDATE "invoices" SET "paid" = $2, "status" = $3 WHERE "id" = $1', [invoice.id, fromCents(applied), status]);

      return {
        admission,
        invoice: { id: invoice.id, number, total: invoice.total },
        deposit: { applied: fromCents(applied), surplus: fromCents(balance - applied), due: fromCents(due - applied) },
      };
    });
  }

  // ---------- تحت الحساب ----------

  // المدفوع تحت الحساب ناقص المرتجع وناقص اللي اتخصم من فاتورة الخروج
  private async depositBalance(m: EntityManager, admissionId: string) {
    const [r] = await m.query(
      `SELECT (SELECT COALESCE(SUM(CASE WHEN "kind" = 'refund' THEN -"amount" ELSE "amount" END), 0) FROM "receipts" WHERE "admissionId" = $1)
            - (SELECT COALESCE(SUM(p."amount"), 0) FROM "payments" p JOIN "admissions" a ON a."invoiceId" = p."invoiceId"
               WHERE a."id" = $1 AND p."method" = 'deposit') AS "balance"`, [admissionId]);
    return toCents(r.balance);
  }

  async deposits(admissionId: string) {
    const rows = await this.dataSource.query(
      'SELECT "number", "kind", "amount", "createdBy", "createdAt" FROM "receipts" WHERE "admissionId" = $1 ORDER BY "createdAt"', [admissionId]);
    return { rows, balance: fromCents(await this.depositBalance(this.dataSource.manager, admissionId)) };
  }

  // إيداع قبل الخروج، أو رد الفايض (قبل الخروج أو بعده)
  receipt(admissionId: string, kind: 'deposit' | 'refund', amount: number, by: string) {
    return this.dataSource.transaction(async (m) => {
      const a = await this.lockAdmission(m, admissionId);
      if (kind === 'deposit' && a.dischargedAt) throw new BadRequestException('المريض خرج، الدفع يبقى على الفاتورة');
      if (kind === 'refund' && toCents(String(amount)) > await this.depositBalance(m, admissionId)) {
        throw new BadRequestException('المبلغ أكبر من رصيد تحت الحساب');
      }
      const [seq] = await m.query(`SELECT nextval('receipt_seq') AS "n"`);
      const [r] = await m.query(
        `INSERT INTO "receipts" ("number", "kind", "patientId", "admissionId", "amount", "createdBy") VALUES ($1, $2, $3, $4, $5, $6) RETURNING "number", "amount"`,
        [`RC-${String(seq.n).padStart(8, '0')}`, kind, a.patient.id, admissionId, amount, by]);
      return r as { number: number; amount: string };
    });
  }

  findAdmissions(onlyOpen: boolean) {
    return this.admissions.find({
      where: onlyOpen ? { dischargedAt: IsNull() } : {},
      order: { admittedAt: 'DESC' },
      take: 100,
    });
  }

  // ---------- أدوات القفل ----------

  private async lockBed(manager: EntityManager, id: string) {
    const bed = await manager
      .getRepository(Bed)
      .createQueryBuilder('b')
      .setLock('pessimistic_write')
      .where('b.id = :id', { id })
      .getOne();
    if (!bed) throw new NotFoundException('السرير غير موجود');
    return bed;
  }

  private async lockAdmission(manager: EntityManager, id: string) {
    const locked = await manager
      .getRepository(Admission)
      .createQueryBuilder('a')
      .setLock('pessimistic_write')
      .where('a.id = :id', { id })
      .getOne();
    if (!locked) throw new NotFoundException('الدخول غير موجود');
    return manager.findOneOrFail(Admission, { where: { id } });
  }
}