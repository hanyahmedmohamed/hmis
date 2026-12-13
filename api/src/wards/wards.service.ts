import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import {
  Invoice,
  InvoiceItem,
  InvoiceStatus,
} from '../billing/invoice.entity';
import { PatientsService } from '../patients/patients.service';
import { AdmitDto } from './dto/admit.dto';
import { CreateBedDto } from './dto/create-bed.dto';
import { CreateWardDto } from './dto/create-ward.dto';
import { Admission, Bed, BedRate, BedStatus, BedType, Ward } from './ward.entity';

const toCents = (v: string | number) => Math.round(Number(v) * 100);
const fromCents = (c: number) => (c / 100).toFixed(2);
const DAY_MS = 86_400_000;

// الأسعار الافتراضية (تقدر تعدّلها من الداتابيز أو نضيف لها رابط بعدين)
const DEFAULT_RATES: Record<BedType, string> = {
  [BedType.General]: '500.00',
  [BedType.SemiDeluxe]: '900.00',
  [BedType.Deluxe]: '1500.00',
};

// عدد أيام الإقامة: أي جزء من اليوم بيتحسب يوم كامل (على الأقل يوم)
function billableDays(from: Date, to: Date) {
  return Math.max(1, Math.ceil((to.getTime() - from.getTime()) / DAY_MS));
}

@Injectable()
export class WardsService implements OnModuleInit {
  constructor(
    @InjectRepository(Ward) private wards: Repository<Ward>,
    @InjectRepository(Bed) private beds: Repository<Bed>,
    @InjectRepository(BedRate) private rates: Repository<BedRate>,
    @InjectRepository(Admission) private admissions: Repository<Admission>,
    private patientsService: PatientsService,
    private dataSource: DataSource,
  ) {}

  async onModuleInit() {
    await this.dataSource.query(
      'CREATE SEQUENCE IF NOT EXISTS invoice_seq START 1',
    );
    for (const type of Object.values(BedType)) {
      const exists = await this.rates.findOne({ where: { type } });
      if (!exists) {
        await this.rates.save(
          this.rates.create({ type, dailyRate: DEFAULT_RATES[type] }),
        );
      }
    }
  }

  // ---------- العنابر والأسرّة ----------

  async createWard(dto: CreateWardDto) {
    const exists = await this.wards.findOne({ where: { name: dto.name } });
    if (exists) throw new ConflictException('اسم العنبر مستخدم بالفعل');
    return this.wards.save(this.wards.create({ name: dto.name }));
  }

  findWards() {
    return this.wards.find({ order: { name: 'ASC' } });
  }

  async createBed(dto: CreateBedDto) {
    const ward = await this.wards.findOne({ where: { id: dto.wardId } });
    if (!ward) throw new NotFoundException('العنبر غير موجود');
    const exists = await this.beds.findOne({
      where: { ward: { id: ward.id }, number: dto.number },
    });
    if (exists) throw new ConflictException('رقم السرير موجود في العنبر ده');
    return this.beds.save(
      this.beds.create({ ward, number: dto.number, type: dto.type }),
    );
  }

  findBeds() {
    return this.beds.find({ order: { number: 'ASC' } });
  }

  findRates() {
    return this.rates.find();
  }

  // ---------- الدخول ----------

  async admit(dto: AdmitDto) {
    const patient = await this.patientsService.findOne(dto.patientId);
    if (!patient) throw new NotFoundException('المريض غير موجود');

    return this.dataSource.transaction(async (manager) => {
      const bed = await this.lockBed(manager, dto.bedId);
      if (bed.status !== BedStatus.Available) {
        throw new ConflictException('السرير مش متاح');
      }

      const open = await manager.findOne(Admission, {
        where: { patient: { id: patient.id }, dischargedAt: IsNull() },
      });
      if (open) throw new ConflictException('المريض عنده دخول مفتوح بالفعل');

      const rate = await manager.findOneOrFail(BedRate, {
        where: { type: bed.type },
      });
      const now = new Date();

      bed.status = BedStatus.Occupied;
      await manager.save(bed);

      return manager.save(
        manager.create(Admission, {
          patient,
          bed,
          reason: dto.reason ?? null,
          dailyRate: rate.dailyRate,
          accruedCharge: '0.00',
          currentSince: now,
          admittedAt: now,
          dischargedAt: null,
        }),
      );
    });
  }

  // ---------- التحويل ----------

  async transfer(admissionId: string, newBedId: string) {
    return this.dataSource.transaction(async (manager) => {
      const admission = await this.lockAdmission(manager, admissionId);
      if (admission.dischargedAt) {
        throw new BadRequestException('الدخول ده خلص بالفعل');
      }
      if (admission.bed.id === newBedId) {
        throw new BadRequestException('المريض على نفس السرير');
      }

      const newBed = await this.lockBed(manager, newBedId);
      if (newBed.status !== BedStatus.Available) {
        throw new ConflictException('السرير الجديد مش متاح');
      }

      const now = new Date();
      // تكلفة الفترة اللي فاتت بسعرها
      const days = billableDays(admission.currentSince, now);
      const periodCents = days * toCents(admission.dailyRate);

      const oldBed = await this.lockBed(manager, admission.bed.id);
      oldBed.status = BedStatus.Available;
      await manager.save(oldBed);

      newBed.status = BedStatus.Occupied;
      await manager.save(newBed);

      const rate = await manager.findOneOrFail(BedRate, {
        where: { type: newBed.type },
      });

      admission.accruedCharge = fromCents(
        toCents(admission.accruedCharge) + periodCents,
      );
      admission.bed = newBed;
      admission.dailyRate = rate.dailyRate;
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
      const lastDays = billableDays(admission.currentSince, now);
      const totalCents =
        toCents(admission.accruedCharge) +
        lastDays * toCents(admission.dailyRate);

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
          total: fromCents(totalCents),
          paid: '0.00',
          status: InvoiceStatus.Unpaid,
          items: [
            manager.create(InvoiceItem, {
              description: `إقامة (سرير ${bed.number}) ${admission.admittedAt.toISOString().slice(0, 10)} إلى ${now.toISOString().slice(0, 10)}`,
              quantity: 1,
              unitPrice: fromCents(totalCents),
            }),
          ],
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