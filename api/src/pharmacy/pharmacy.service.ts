import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { DoctorsService } from '../doctors/doctors.service';
import { openAdmission, recentVisit } from '../billing/encounter';
import { StockService } from '../inventory/stock.service';
import { PatientsService } from '../patients/patients.service';
import { AddBatchDto } from './dto/add-batch.dto';
import { CreateDrugDto } from './dto/create-drug.dto';
import { CreatePrescriptionDto } from './dto/create-prescription.dto';
import {
  Drug,
  DrugBatch,
  Prescription,
  PrescriptionItem,
  PrescriptionStatus,
} from './pharmacy.entity';

// تاريخ اليوم بصيغة YYYY-MM-DD (للمقارنة مع expiryDate)
const today = () => new Date().toISOString().slice(0, 10);

@Injectable()
export class PharmacyService {
  constructor(
    @InjectRepository(Drug) private drugs: Repository<Drug>,
    @InjectRepository(DrugBatch) private batches: Repository<DrugBatch>,
    @InjectRepository(Prescription) private prescriptions: Repository<Prescription>,
    private patientsService: PatientsService,
    private doctorsService: DoctorsService,
    private dataSource: DataSource,
    private stock: StockService,
  ) {}

  // ---------- الأدوية والمخزون ----------

  async createDrug(dto: CreateDrugDto) {
    const exists = await this.drugs.findOne({ where: { name: dto.name } });
    if (exists) throw new ConflictException('الدواء موجود بالفعل');
    const drug = await this.drugs.save(
      this.drugs.create({
        name: dto.name,
        unit: dto.unit ?? 'علبة',
        reorderLevel: dto.reorderLevel ?? 10,
      }),
    );
    // كل دواء جديد يبقى صنف في نظام المخازن
    await this.dataSource.query(
      `INSERT INTO "inv_items" ("name", "unit", "minQty", "drugId")
       VALUES (CASE WHEN EXISTS (SELECT 1 FROM "inv_items" WHERE "name" = $1) THEN $1 || ' (دواء)' ELSE $1 END, $2, $3, $4)`,
      [drug.name, drug.unit, drug.reorderLevel, drug.id],
    );
    return drug;
  }

  async addBatch(dto: AddBatchDto, by: string) {
    if (true as boolean) throw new BadRequestException('إضافة الرصيد من شاشة إذن الإضافة الخارجي بس');
    const drug = await this.drugs.findOne({ where: { id: dto.drugId } });
    if (!drug) throw new NotFoundException('الدواء غير موجود');
    if (dto.expiryDate.slice(0, 10) <= today()) {
      throw new BadRequestException('تاريخ الصلاحية لازم يكون في المستقبل');
    }
    return this.dataSource.transaction(async (m) => {
      const [item] = await m.query('SELECT "id" FROM "inv_items" WHERE "drugId" = $1', [drug.id]);
      const [store] = await m.query(`SELECT "id" FROM "stores" WHERE "kind" = 'pharmacy' AND "isActive" LIMIT 1`);
      if (!item || !store) throw new BadRequestException('الدواء أو مخزن الصيدلية مش متسجل في نظام المخازن');
      await this.stock.move(m, {
        storeId: store.id,
        itemId: item.id,
        qty: dto.quantity,
        type: 'receipt',
        batchNumber: dto.batchNumber,
        expiryDate: dto.expiryDate.slice(0, 10),
        note: 'استلام من شاشة الصيدلية',
        byUser: by,
      });
      await this.stock.assertPriced(m, item.id);
      return { ok: true };
    });
  }

  // المخزون الصالح فقط (غير المنتهي) لكل دواء، من أرصدة مخزن الصيدلية
  async findStock() {
    const rows: {
      id: string;
      name: string;
      unit: string;
      reorderLevel: number;
      stock: string;
      nearestExpiry: string | null;
    }[] = await this.dataSource.query(
      `SELECT d.id, d.name, d.unit, d."reorderLevel",
              COALESCE(SUM(b.qty) FILTER (WHERE b."expiryDate" > CURRENT_DATE), 0) AS stock,
              MIN(b."expiryDate") FILTER (WHERE b."expiryDate" > CURRENT_DATE AND b.qty > 0) AS "nearestExpiry"
       FROM drugs d
       LEFT JOIN inv_items i ON i."drugId" = d.id
       LEFT JOIN stock_balances b ON b."itemId" = i.id AND b."storeId" = (SELECT id FROM stores WHERE kind = 'pharmacy' AND "isActive" LIMIT 1)
       GROUP BY d.id ORDER BY d.name`,
    );
    return rows.map((r) => ({ ...r, stock: Number(r.stock) }));
  }

  // تنبيهات: ناقص عن حد الطلب، أو دفعات تنتهي خلال 90 يوم، أو منتهية
  async findAlerts() {
    const stock = await this.findStock();
    const low = stock.filter((s) => s.stock <= s.reorderLevel);
    const batches: {
      drug: string;
      batchNumber: string;
      quantity: number;
      expiryDate: string;
      expired: boolean;
    }[] = await this.dataSource.query(
      `SELECT d.name AS drug, b."batchNumber", b.qty AS quantity, b."expiryDate",
              (b."expiryDate" <= CURRENT_DATE) AS expired
       FROM stock_balances b JOIN inv_items i ON i.id = b."itemId" JOIN drugs d ON d.id = i."drugId"
       WHERE b."storeId" = (SELECT id FROM stores WHERE kind = 'pharmacy' AND "isActive" LIMIT 1)
         AND b.qty > 0 AND b."expiryDate" <= CURRENT_DATE + INTERVAL '90 days'
       ORDER BY b."expiryDate"`,
    );
    return { lowStock: low, expiring: batches };
  }

  // ---------- الروشتات ----------

  async createPrescription(dto: CreatePrescriptionDto) {
    const patient = await this.patientsService.findOne(dto.patientId);
    if (!patient) throw new NotFoundException('المريض غير موجود');
    const doctor = await this.doctorsService.findOne(dto.doctorId);

    const items: PrescriptionItem[] = [];
    for (const i of dto.items) {
      const drug = await this.drugs.findOne({ where: { id: i.drugId } });
      if (!drug) throw new NotFoundException('دواء غير موجود في الروشتة');
      items.push(
        this.dataSource.manager.create(PrescriptionItem, {
          drug,
          quantity: i.quantity,
          instructions: i.instructions ?? null,
        }),
      );
    }
    // الروشتة لازم تتربط بزيارة عشان تنزل في الفاتورة
    return this.dataSource.transaction(async (m) => {
      if (await openAdmission(m, patient.id)) {
        throw new BadRequestException('المريض داخلي، اصرف له من أوردرات المرضى');
      }
      const visit = await recentVisit(m, patient.id);
      if (!visit) throw new BadRequestException('المريض مالوش زيارة مفتوحة، افتح زيارة الأول');
      const rx = await m.save(m.create(Prescription, { patient, doctor, items }));
      await m.query('UPDATE "prescriptions" SET "visitId" = $2 WHERE "id" = $1', [rx.id, visit.id]);
      return rx;
    });
  }

  findPrescriptions(status?: string) {
    return this.prescriptions.find({
      where: status ? { status: status as PrescriptionStatus } : {},
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  // الصرف: FEFO من مخزن الصيدلية، كله أو ولا حاجة
  async dispense(id: string, by: string) {
    return this.dataSource.transaction(async (manager) => {
      const rx = await manager
        .getRepository(Prescription)
        .createQueryBuilder('p')
        .setLock('pessimistic_write')
        .where('p.id = :id', { id })
        .getOne();
      if (!rx) throw new NotFoundException('الروشتة غير موجودة');
      if (rx.status !== PrescriptionStatus.Pending) {
        throw new BadRequestException('الروشتة مش في حالة انتظار');
      }

      const full = await manager.findOneOrFail(Prescription, { where: { id } });
      const [store] = await manager.query(`SELECT "id" FROM "stores" WHERE "kind" = 'pharmacy' AND "isActive" LIMIT 1`);
      if (!store) throw new BadRequestException('مفيش مخزن صيدلية');

      for (const item of full.items) {
        const [it] = await manager.query('SELECT "id" FROM "inv_items" WHERE "drugId" = $1', [item.drug.id]);
        if (!it) throw new BadRequestException(`${item.drug.name} مش متسجل في نظام المخازن`);
        await this.stock.issueFefo(manager, {
          storeId: store.id,
          itemId: it.id,
          qty: item.quantity,
          type: 'issue',
          refType: 'prescription',
          refId: id,
          note: full.patient.fullName,
          byUser: by,
        });
      }

      await manager.update(Prescription, id, {
        status: PrescriptionStatus.Dispensed,
        dispensedAt: new Date(),
      });
      return manager.findOneOrFail(Prescription, { where: { id } });
    });
  }

  async cancelPrescription(id: string) {
    const rx = await this.prescriptions.findOne({ where: { id } });
    if (!rx) throw new NotFoundException('الروشتة غير موجودة');
    if (rx.status !== PrescriptionStatus.Pending) {
      throw new BadRequestException('مينفعش تلغي روشتة اتصرفت أو اتلغت');
    }
    rx.status = PrescriptionStatus.Cancelled;
    return this.prescriptions.save(rx);
  }
}