import { missingForDischarge } from './clearances';
import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import { Invoice, InvoiceItem, InvoiceStatus } from '../billing/invoice.entity';
import { insurerShare } from '../billing/insurer';
import { companyShares } from '../billing/shares';
import { byLine, printShares, PrintInvoice } from '../billing/print-shares';
import { patientItems } from '../billing/unbilled';
import { PatientsService } from '../patients/patients.service';
import { dayLines, operationSnapshot } from './stay-pricing';
import { SurgeryAdmissionDto } from './dto/surgery-admission.dto';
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
         ) x JOIN "inv_items" i ON i."id" = x."itemId" WHERE NOT i."excluded" GROUP BY 1`,
        [admission.id],
      );
      const extra = [];
      for (const [drug, label, key] of [[false, 'مستلزمات', 'suppliesLimit'], [true, 'أدوية', 'drugsLimit']] as const) {
        const used = toCents(rows.find((x) => x.drug === drug)?.amount ?? '0');
        const limit = fromCents(ops.reduce((s, o) => s + toCents(o[key]), 0));
        usage.push({ label, used: fromCents(used), limit });
        if (used > toCents(limit)) extra.push({ description: `${label} زيادة عن حد العملية`, quantity: 1, unitCents: used - toCents(limit), category: label });
      }
      // الخدمة الطبية للعملية سطر لوحدها
      const heads = ops.flatMap((o, i) => [
        { description: `عملية ${o.name}`, quantity: 1, unitCents: o.priceCents - (o.feeCents ?? 0), category: o.category ?? 'عمليات', serviceId: o.serviceId, key: `op:${i}` },
        ...(o.feeCents ? [{ description: `خدمة طبية ${o.category}: ${o.name}`, quantity: 1, unitCents: o.feeCents, category: o.category ?? 'عمليات', feeOf: `op:${i}` }] : []),
      ]);
      r.lines.unshift(...heads);
      r.lines.push(...extra);
      r.totalCents += [...heads, ...extra].reduce((s, l) => s + l.unitCents, 0);
    }
    const carried = toCents(admission.accruedCharge);
    if (carried) r.lines.unshift({ description: 'إقامة سابقة قبل التحويل', quantity: 1, unitCents: carried, category: 'إقامة' });
    // الخدمات المحمّلة على المريض، والأدوية والمستلزمات (في العملية بتتحسب الزيادة عن الحد بس، فوق)
    const items = await patientItems(db, { admissionId: admission.id }, !!admission.dischargedAt);
    const fixed = [...r.lines]; // الإقامة والعملية، من غير الخدمات والمنصرف
    const added = [...coverIncluded(items.charges, ops), ...(op ? items.supplies.filter((s) => s.excluded) : items.supplies)];
    r.lines.push(...added);
    r.totalCents += added.reduce((s, l) => s + l.quantity * l.unitCents, 0);
    return { ...r, fixed, usage, totalCents: r.totalCents + carried, markBilled: items.markBilled };
  }

  async shares(admissionId: string) {
    const admission = await this.admissions.findOne({ where: { id: admissionId } });
    if (!admission || admission.dischargedAt) throw new BadRequestException('مفيش دخول مفتوح');
    return this.dataSource.transaction(async (m) => {
      const st = await this.statement(admission, new Date(), m);
      const s = await companyShares(m, admission.companyId, admissionId, st.lines);
      return {
        company: s?.name ?? null,
        lines: st.lines.map((l, i) => ({ id: 'id' in l ? l.id : undefined, description: l.description, total: (l.quantity * l.unitCents) / 100, company: (s?.company[i] ?? 0) / 100 })),
      };
    });
  }

  // كارت المريض في شاشة حساب الداخلي
  async summary(admissionId: string) {
    const [head] = await this.dataSource.query(
      `SELECT p."fullName", p."mrn", p."gender", a."encounterNo", a."admittedAt", a."dischargedAt",
              a."registration"->>'checkOut' AS "expectedOut",
              date_part('year', age(a."admittedAt"::date, p."dob"))::int AS "years",
              date_part('month', age(a."admittedAt"::date, p."dob"))::int AS "months",
              co."name" AS "companyName", r."name" AS "room", b."number" AS "bed", a."operation",
              COALESCE(u1."fullName", (
                SELECT su."fullName" FROM "surgeries" s JOIN "doctors" sd ON sd."id" = s."surgeonId" JOIN "users" su ON su."id" = sd."userId"
                WHERE s."patientId" = a."patientId" AND s."startsAt" >= a."admittedAt" AND s."status" <> 'cancelled'
                  AND (a."dischargedAt" IS NULL OR s."startsAt" <= a."dischargedAt")
                ORDER BY s."startsAt" LIMIT 1)) AS "doctorName",
              a."registration"->>'secondDoctorId' AS "secondDoctorId"
       FROM "admissions" a JOIN "patients" p ON p."id" = a."patientId"
       JOIN "beds" b ON b."id" = a."bedId" JOIN "rooms" r ON r."id" = b."roomId"
       LEFT JOIN "companies" co ON co."id" = a."companyId"
       LEFT JOIN "doctors" d1 ON d1."id"::text = a."registration"->>'doctorId'
       LEFT JOIN "users" u1 ON u1."id" = d1."userId"
       WHERE a."id" = $1`, [admissionId]);
    if (!head) throw new NotFoundException('الدخول غير موجود');
    const doctors = await this.dataSource.query(
      'SELECT d."id", u."fullName" AS "name" FROM "doctors" d JOIN "users" u ON u."id" = d."userId" ORDER BY u."fullName"');

    const { lines } = await this.shares(admissionId);
    const insurer = lines.reduce((s, l) => s + Math.round(l.company * 100), 0);
    const patient = lines.reduce((s, l) => s + Math.round(l.total * 100), 0) - insurer;
    const discount = 0; // لسه مفيش خصم على الدخول في النظام
    const paid = await this.depositBalance(this.dataSource.manager, admissionId);
    const due = patient - discount;
    const { operation, ...rest } = head;
    return {
      ...rest,
      operations: ((operation ?? []) as { name: string }[]).map((o) => o.name),
      doctors,
      patientShare: patient / 100,
      insurerShare: insurer / 100,
      discount: discount / 100,
      due: due / 100,
      paid: paid / 100,
      remaining: (due - paid) / 100,
    };
  }

  async setSecondDoctor(admissionId: string, doctorId: string | null) {
    if (doctorId) {
      const [d] = await this.dataSource.query('SELECT "id" FROM "doctors" WHERE "id" = $1', [doctorId]);
      if (!d) throw new NotFoundException('الطبيب غير موجود');
    }
    const rows = await this.dataSource.query(
      `WITH u AS (UPDATE "admissions" SET "registration" = COALESCE("registration", '{}'::jsonb) || $2::jsonb
         WHERE "id" = $1 AND "dischargedAt" IS NULL RETURNING "id") SELECT "id" FROM u`,
      [admissionId, JSON.stringify({ secondDoctorId: doctorId })]);
    if (!rows.length) throw new BadRequestException('مفيش دخول مفتوح');
    return { ok: true };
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
              co."name" AS "companyName", COALESCE(co."isCash", true) AS "isCash", pl."name" AS "listName", u."fullName" AS "accountant", a."encounterNo", a."billClosedAt"
       FROM "admissions" a JOIN "patients" p ON p."id" = a."patientId" LEFT JOIN "companies" co ON co."id" = a."companyId"
       LEFT JOIN "price_lists" pl ON pl."id" = COALESCE(co."listId", a."listId", (SELECT "id" FROM "price_lists" WHERE "isDefault"))
       LEFT JOIN "users" u ON u."email" = $2
       WHERE a."id" = $1`,
      [admissionId, email],
    );

    // مع العملية المنصرف داخل سعرها، والزيادة عن الحد موجودة في سطور العملية
    const supplyQty = out ? 'l."invoicedQty"' : 'l."dispensedQty" - l."returnedQty"';
    // مع العملية بيظهر المستثنى بس
    const onlyExcluded = admission.operation?.length ? 'AND i."excluded"' : '';
    const supplies = `
       UNION ALL
       SELECT CASE WHEN i."drugId" IS NULL THEN 'مستلزمات' ELSE 'أدوية' END, i."code", i."name", o."createdAt", ${supplyQty}, COALESCE(l."unitPrice", i."salePrice"), NULL::uuid, l."id", NULL::uuid
       FROM "patient_order_lines" l JOIN "patient_orders" o ON o."id" = l."orderId" JOIN "inv_items" i ON i."id" = l."itemId"
       WHERE o."admissionId" = $1 AND ${supplyQty} > 0 ${onlyExcluded}
       UNION ALL
       SELECT CASE WHEN i."drugId" IS NULL THEN 'مستلزمات' ELSE 'أدوية' END, i."code", i."name", s."createdAt", s."qty", COALESCE(s."unitPrice", i."salePrice"), NULL::uuid, s."id", NULL::uuid
       FROM "custody_settlements" s JOIN "custody_lines" l ON l."id" = s."lineId" JOIN "inv_items" i ON i."id" = l."itemId"
       WHERE s."admissionId" = $1 AND s."type" = 'consume' AND s."status" = 'done' ${onlyExcluded}`;
    const items = await db.query(
      `SELECT COALESCE(NULLIF(cat."nameEn", ''), x."department") AS "department", x."code", x."name", x."date", x."qty", x."unitPrice", false AS "paid", x."serviceId", x."id", x."parentId"
       FROM (
         SELECT c."category" AS "department", sv."code" AS "code", c."description" AS "name", c."createdAt" AS "date", c."qty" AS "qty", c."unitPrice" AS "unitPrice", c."serviceId" AS "serviceId", c."id" AS "id", c."parentId" AS "parentId"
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

    const printInvoices: PrintInvoice[] = out
      ? await db.query(
          `SELECT i."total", i."insurerShare", i."companyByLine" FROM "admissions" a JOIN "invoices" i ON i."id" = a."invoiceId" WHERE a."id" = $1 AND i."status" <> 'void'`,
          [admissionId])
      : [];
    const s = out ? null : await companyShares(db.manager, admission.companyId, admissionId, st.lines);
    const printLines = [...fixed, ...coverIncluded(items.map((i: { qty: number; serviceId: string | null }) => ({ ...i, quantity: Number(i.qty) })), admission.operation ?? []).map((i) => ({ ...i, qty: i.quantity }))];

    return {
      ...head,
      inpatient: true,
      type: admission.operation?.length ? `Inpatient - ${admission.operation.map((o) => o.name).join(' + ')}` : 'Inpatient',
      doctorName: null,
      admittedAt: admission.admittedAt,
      dischargedAt: out,
      lines: printShares(printLines, printInvoices, s ? byLine(st.lines, s.company) : {}),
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

  // تسجيل عملية: دخول + باكدج العملية + حجز أوضة العمليات، كله مع بعض أو ولا حاجة
  async admitForSurgery(dto: SurgeryAdmissionDto) {
    const checkIn = new Date(dto.checkIn);
    const startsAt = new Date(dto.surgeryAt);
    const endsAt = new Date(startsAt.getTime() + dto.durationMinutes * 60_000);
    if (checkIn.getTime() > Date.now() + 5 * 60_000) throw new BadRequestException('تاريخ الدخول مينفعش يكون في المستقبل');
    if (startsAt < checkIn) throw new BadRequestException('ميعاد العملية قبل تاريخ الدخول');
    if (dto.checkOut.slice(0, 10) < dto.surgeryAt.slice(0, 10)) throw new BadRequestException('تاريخ الخروج قبل ميعاد العملية');
    if (dto.insurerId && dto.cardExpiry && dto.cardExpiry.slice(0, 10) < dto.checkIn.slice(0, 10)) {
      throw new BadRequestException('كارنيه التأمين منتهي');
    }

    return this.admit(dto, {
      at: checkIn,
      operationAt: startsAt,
      after: async (m, admissionId) => {
        const [theatre] = await m.query('SELECT "status" FROM "theatres" WHERE "id" = $1 FOR UPDATE', [dto.theatreId]);
        if (!theatre) throw new NotFoundException('غرفة العمليات غير موجودة');
        if (theatre.status !== 'active') throw new BadRequestException('غرفة العمليات في صيانة');
        const [doctor] = await m.query('SELECT "id" FROM "doctors" WHERE "id" = $1', [dto.doctorId]);
        if (!doctor) throw new NotFoundException('الطبيب غير موجود');
        await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [dto.doctorId]);
        const busy: { theatre: boolean }[] = await m.query(
          `SELECT ("theatreId" = $1) AS "theatre" FROM "surgeries" WHERE ("theatreId" = $1 OR "surgeonId" = $2)
             AND "status" IN ('scheduled', 'in_progress') AND "startsAt" < $4 AND "endsAt" > $3 LIMIT 1`,
          [dto.theatreId, dto.doctorId, startsAt, endsAt]);
        if (busy.length) throw new ConflictException(busy[0].theatre ? 'غرفة العمليات محجوزة في الوقت ده' : 'الجرّاح عنده عملية في نفس الوقت');
        const [op] = await m.query('SELECT "name" FROM "price_list" WHERE "id" = $1', [dto.operationId]);
        await m.query(
          `INSERT INTO "surgeries" ("patientId", "surgeonId", "theatreId", "procedure", "startsAt", "endsAt", "anesthesia")
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [dto.patientId, dto.doctorId, dto.theatreId, op.name, startsAt, endsAt, dto.anesthesia]);
        await m.query('UPDATE "patients" SET "insurerId" = $2 WHERE "id" = $1', [dto.patientId, dto.insurerId ?? null]);
        const { doctorId, checkOut, cardNo, cardExpiry, referredBy, employer, accompanying, comment } = dto;
        await m.query('UPDATE "admissions" SET "registration" = $2::jsonb WHERE "id" = $1',
          [admissionId, JSON.stringify({ doctorId, checkOut, cardNo, cardExpiry, referredBy, employer, accompanying, comment })]);
      },
    });
  }

  async admit(dto: AdmitDto, extra?: { at: Date; operationAt: Date; after: (m: EntityManager, admissionId: string) => Promise<void> }) {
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

      const now = extra?.at ?? new Date();

      bed.status = BedStatus.Occupied;
      await manager.save(bed);

      const admission = await manager.save(
        manager.create(Admission, {
          patient,
          bed,
          reason: dto.reason ?? null,
          companyId,
          listId,
          operation: operation ? [{ ...operation, addedAt: (extra?.operationAt ?? now).toISOString() }] : null,
          dailyRate: this.dayTotal(day.lines),
          accruedCharge: '0.00',
          segments: [{ from: now.toISOString(), ...day }],
          currentSince: now,
          admittedAt: now,
          dischargedAt: null,
        }),
      );
      await extra?.after(manager, admission.id);
      return admission;
    });
  }

  theatres() {
    return this.dataSource.query(`SELECT "id", "name" FROM "theatres" WHERE "status" = 'active' ORDER BY "name"`);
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

      const [gate] = await manager.query('SELECT "dischargeOrder", "clearances" FROM "admissions" WHERE "id" = $1', [admissionId]);
      const missing = missingForDischarge(gate.dischargeOrder, gate.clearances);
      if (missing) throw new BadRequestException(missing);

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

      // الآجل: نصيب الشركة حسب العقد. النقدي: تأمين المريض
      const shares = await companyShares(manager, admission.companyId, admissionId, statement.lines);
      const insurer = shares
        ? { name: shares.name, cents: shares.total }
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
          items: statement.lines.map((l, i) =>
            manager.create(InvoiceItem, {
              companyShare: shares ? fromCents(shares.company[i]) : null,
              description: l.description,
              quantity: l.quantity,
              unitPrice: fromCents(l.unitCents),
            }),
          ),
        }),
      );

      await statement.markBilled(invoice.id);
      if (shares) await manager.query('UPDATE "invoices" SET "companyByLine" = $2::jsonb WHERE "id" = $1', [invoice.id, JSON.stringify(byLine(statement.lines, shares.company))]);
      await manager.query('UPDATE "invoices" SET "encounterId" = $2, "companyByCategory" = $3::jsonb WHERE "id" = $1',
        [invoice.id, admissionId, shares ? JSON.stringify(shares.byCategory) : null]);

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