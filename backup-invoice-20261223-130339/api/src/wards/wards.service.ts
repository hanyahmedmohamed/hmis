import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import { Invoice, InvoiceItem, InvoiceStatus } from '../billing/invoice.entity';
import { patientItems } from '../billing/unbilled';
import { PatientsService } from '../patients/patients.service';
import { dayLines, operationSnapshot } from './stay-pricing';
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
    const op = admission.operation;
    const r = stayCharges(admission.segments, to, op?.stayDays ?? 0);
    const usage: { label: string; used: string; limit: string }[] = [];
    if (op) {
      // المنصرف للمريض: اللي ليه drugId دوا، والباقي مستلزمات
      const rows: { drug: boolean; amount: string }[] = await db.query(
        `SELECT (i."drugId" IS NOT NULL) AS "drug", sum(x."qty" * i."salePrice") AS "amount"
         FROM (
           SELECT l."itemId", l."dispensedQty" - l."returnedQty" AS "qty"
           FROM "patient_orders" o JOIN "patient_order_lines" l ON l."orderId" = o."id" WHERE o."admissionId" = $1
           UNION ALL
           SELECT c."itemId", s."qty" FROM "custody_settlements" s JOIN "custody_lines" c ON c."id" = s."lineId"
           WHERE s."admissionId" = $1 AND s."type" = 'consume' AND s."status" = 'done'
         ) x JOIN "inv_items" i ON i."id" = x."itemId" GROUP BY 1`,
        [admission.id],
      );
      const extra = [];
      for (const [drug, label, limit] of [[false, 'مستلزمات', op.suppliesLimit], [true, 'أدوية', op.drugsLimit]] as const) {
        const used = toCents(rows.find((x) => x.drug === drug)?.amount ?? '0');
        usage.push({ label, used: fromCents(used), limit });
        if (used > toCents(limit)) extra.push({ description: `${label} زيادة عن حد العملية`, quantity: 1, unitCents: used - toCents(limit) });
      }
      const head = { description: `عملية ${op.name}`, quantity: 1, unitCents: op.priceCents };
      r.lines.unshift(head);
      r.lines.push(...extra);
      r.totalCents += [head, ...extra].reduce((s, l) => s + l.unitCents, 0);
    }
    const carried = toCents(admission.accruedCharge);
    if (carried) r.lines.unshift({ description: 'إقامة سابقة قبل التحويل', quantity: 1, unitCents: carried });
    // الخدمات المحمّلة على المريض، والأدوية والمستلزمات (في العملية بتتحسب الزيادة عن الحد بس، فوق)
    const items = await patientItems(db, { admissionId: admission.id }, !!admission.dischargedAt);
    const added = [...items.charges, ...(op ? [] : items.supplies)];
    r.lines.push(...added);
    r.totalCents += added.reduce((s, l) => s + l.quantity * l.unitCents, 0);
    return { ...r, usage, totalCents: r.totalCents + carried, markBilled: items.markBilled };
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
          operation,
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

      const invoice = await manager.save(
        manager.create(Invoice, {
          number,
          patient: admission.patient,
          appointment: null,
          total: fromCents(statement.totalCents),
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

      return { admission, invoice: { id: invoice.id, number, total: invoice.total } };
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