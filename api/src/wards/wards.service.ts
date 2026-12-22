import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import { Invoice, InvoiceItem, InvoiceStatus } from '../billing/invoice.entity';
import { effectivePrices } from '../inventory/list-pricing';
import { PricesController } from '../inventory/prices.controller';
import { PatientsService } from '../patients/patients.service';
import { AdmitDto } from './dto/admit.dto';
import { Admission, Bed, BedStatus, OperationSnapshot } from './ward.entity';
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

  // بنود اليوم الواحد: سعر الإقامة + خدمات النوع + سطر الخدمة الطبية، بقايمة الشركة أو الأساسية
  async dayLines(bedId: string, companyId: string | null, listId: string | null): Promise<{ label: string; lines: DayLine[] }> {
    const [room] = await this.dataSource.query(
      `SELECT b."number", r."name" AS "room", f."name" AS "floor", t."id" AS "typeId", t."name" AS "type", t."serviceId"
       FROM "beds" b JOIN "rooms" r ON r."id" = b."roomId" JOIN "floors" f ON f."id" = r."floorId"
       JOIN "accommodation_types" t ON t."id" = r."typeId" WHERE b."id" = $1`,
      [bedId],
    );
    if (!room) throw new BadRequestException('السرير مش مربوط بغرفة ونوع إقامة');
    const extra: { serviceId: string; qty: number }[] = await this.dataSource.query('SELECT "serviceId", "qty" FROM "accommodation_services" WHERE "typeId" = $1', [room.typeId]);
    const items = [{ serviceId: room.serviceId as string, qty: 1 }, ...extra];
    const ids = items.map((i) => i.serviceId);
    const names = new Map<string, string>(
      (await this.dataSource.query('SELECT "id", "name" FROM "price_list" WHERE "id" = ANY($1::uuid[])', [ids])).map((r: { id: string; name: string }) => [r.id, r.name]),
    );

    // لو فيه خدمة من غير سعر نقول اسمها بدل ما تنزل بصفر
    const [list] = companyId
      ? await this.dataSource.query('SELECT "listId" AS "id" FROM "companies" WHERE "id" = $1', [companyId])
      : await this.dataSource.query('SELECT "id" FROM "price_lists" WHERE CASE WHEN $1::uuid IS NULL THEN "isDefault" ELSE "id" = $1::uuid END', [listId]);
    if (!list) throw new BadRequestException('الشركة أو قايمة الأسعار مش موجودة');
    const priced = await effectivePrices(this.dataSource, list.id);
    const special: { serviceId: string }[] = companyId
      ? await this.dataSource.query('SELECT "serviceId" FROM "company_service_prices" WHERE "companyId" = $1', [companyId])
      : [];
    const missing = ids.filter((id) => !priced.has(id) && !special.some((s) => s.serviceId === id));
    if (missing.length) throw new BadRequestException(`خدمات مش مسعّرة في قايمة الأسعار: ${missing.map((id) => names.get(id)).join('، ')}`);

    const quote = await new PricesController(this.dataSource).quoteBasket(items, companyId ?? undefined, list.id);
    const lines: DayLine[] = [
      ...quote.lines.map((l) => ({ name: names.get(l.serviceId)!, qty: l.qty, unitCents: toCents(l.unitPrice) })),
      ...quote.feeLines.map((f) => ({ name: `خدمة طبية ${f.category}`, qty: 1, unitCents: toCents(f.amount) })),
    ];
    return { label: `${room.floor} / ${room.room} / سرير ${room.number}`, lines };
  }

  private dayTotal(lines: DayLine[]) {
    return fromCents(lines.reduce((s, l) => s + l.qty * l.unitCents, 0));
  }

  // سعر العملية من قايمة المريض مع حدودها
  private async operationSnapshot(serviceId: string, companyId: string | null, listId: string | null): Promise<OperationSnapshot> {
    const [op] = await this.dataSource.query(
      'SELECT o.*, s."name" FROM "operation_packages" o JOIN "price_list" s ON s."id" = o."serviceId" WHERE o."serviceId" = $1',
      [serviceId],
    );
    if (!op) throw new BadRequestException('العملية مش متظبطة');
    const [list] = companyId
      ? await this.dataSource.query('SELECT "listId" AS "id" FROM "companies" WHERE "id" = $1', [companyId])
      : await this.dataSource.query('SELECT "id" FROM "price_lists" WHERE CASE WHEN $1::uuid IS NULL THEN "isDefault" ELSE "id" = $1::uuid END', [listId]);
    if (!list) throw new BadRequestException('الشركة أو قايمة الأسعار مش موجودة');
    const special = companyId
      ? await this.dataSource.query('SELECT 1 FROM "company_service_prices" WHERE "companyId" = $1 AND "serviceId" = $2', [companyId, serviceId])
      : [];
    if (!special.length && !(await effectivePrices(this.dataSource, list.id)).has(serviceId)) {
      throw new BadRequestException(`العملية مش مسعّرة في قايمة الأسعار: ${op.name}`);
    }
    const quote = await new PricesController(this.dataSource).quoteBasket([{ serviceId, qty: 1 }], companyId ?? undefined, list.id);
    const priceCents = [...quote.lines.map((l) => toCents(l.unitPrice)), ...quote.feeLines.map((f) => toCents(f.amount))].reduce((a, b) => a + b, 0);
    return { serviceId, name: op.name, priceCents, stayDays: op.stayDays, suppliesLimit: op.suppliesLimit, drugsLimit: op.drugsLimit };
  }

  private async statement(admission: Admission, to: Date, db: EntityManager = this.dataSource.manager) {
    if (!admission.segments?.length) throw new BadRequestException('الدخول ده مالوش بنود إقامة');
    const op = admission.operation;
    const r = stayCharges(admission.segments, to, op?.stayDays ?? 0);
    const usage: { label: string; used: string; limit: string }[] = [];
    if (op) {
      // المنصرف للمريض: اللي ليه drugId دوا، والباقي مستلزمات
      const rows: { drug: boolean; amount: string }[] = await db.query(
        `SELECT (i."drugId" IS NOT NULL) AS "drug", sum(l."dispensedQty" * i."salePrice") AS "amount"
         FROM "patient_orders" o JOIN "patient_order_lines" l ON l."orderId" = o."id" JOIN "inv_items" i ON i."id" = l."itemId"
         WHERE o."admissionId" = $1 GROUP BY 1`,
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
    return { ...r, usage, totalCents: r.totalCents + carried };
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
    const { lines } = await this.dayLines(bedId, companyId, listId);
    return {
      lines: lines.map((l) => ({ name: l.name, quantity: l.qty, unitPrice: fromCents(l.unitCents) })),
      total: this.dayTotal(lines),
    };
  }

  // ---------- الدخول ----------

  async admit(dto: AdmitDto) {
    const patient = await this.patientsService.findOne(dto.patientId);
    if (!patient) throw new NotFoundException('المريض غير موجود');

    const companyId = dto.companyId ?? null;
    const listId = companyId ? null : (dto.listId ?? null);
    const day = await this.dayLines(dto.bedId, companyId, listId);
    const operation = dto.operationId ? await this.operationSnapshot(dto.operationId, companyId, listId) : null;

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
    const day = await this.dayLines(newBedId, current.companyId, current.listId);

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