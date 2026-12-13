import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { DoctorsService } from '../doctors/doctors.service';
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
  ) {}

  // ---------- الأدوية والمخزون ----------

  async createDrug(dto: CreateDrugDto) {
    const exists = await this.drugs.findOne({ where: { name: dto.name } });
    if (exists) throw new ConflictException('الدواء موجود بالفعل');
    return this.drugs.save(
      this.drugs.create({
        name: dto.name,
        unit: dto.unit ?? 'علبة',
        reorderLevel: dto.reorderLevel ?? 10,
      }),
    );
  }

  async addBatch(dto: AddBatchDto) {
    const drug = await this.drugs.findOne({ where: { id: dto.drugId } });
    if (!drug) throw new NotFoundException('الدواء غير موجود');
    if (dto.expiryDate.slice(0, 10) <= today()) {
      throw new BadRequestException('تاريخ الصلاحية لازم يكون في المستقبل');
    }
    return this.batches.save(
      this.batches.create({
        drug,
        batchNumber: dto.batchNumber,
        quantity: dto.quantity,
        expiryDate: dto.expiryDate.slice(0, 10),
      }),
    );
  }

  // المخزون الصالح فقط (غير المنتهي) لكل دواء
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
              COALESCE(SUM(b.quantity) FILTER (WHERE b."expiryDate" > CURRENT_DATE), 0) AS stock,
              MIN(b."expiryDate") FILTER (WHERE b."expiryDate" > CURRENT_DATE AND b.quantity > 0) AS "nearestExpiry"
       FROM drugs d
       LEFT JOIN drug_batches b ON b."drugId" = d.id
       GROUP BY d.id
       ORDER BY d.name`,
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
      `SELECT d.name AS drug, b."batchNumber", b.quantity, b."expiryDate",
              (b."expiryDate" <= CURRENT_DATE) AS expired
       FROM drug_batches b JOIN drugs d ON d.id = b."drugId"
       WHERE b.quantity > 0 AND b."expiryDate" <= CURRENT_DATE + INTERVAL '90 days'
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
    return this.prescriptions.save(
      this.prescriptions.create({ patient, doctor, items }),
    );
  }

  findPrescriptions(status?: string) {
    return this.prescriptions.find({
      where: status ? { status: status as PrescriptionStatus } : {},
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  // الصرف: FEFO (الأقرب صلاحية الأول)، كله أو ولا حاجة
  async dispense(id: string) {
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

      for (const item of full.items) {
        let needed = item.quantity;

        // الدفعات الصالحة فقط، مقفولة، مرتبة بالأقرب صلاحية
        const available = await manager
          .getRepository(DrugBatch)
          .createQueryBuilder('b')
          .setLock('pessimistic_write')
          .where('b.drugId = :d', { d: item.drug.id })
          .andWhere('b.quantity > 0')
          .andWhere('b.expiryDate > CURRENT_DATE')
          .orderBy('b.expiryDate', 'ASC')
          .getMany();

        for (const batch of available) {
          if (needed === 0) break;
          const take = Math.min(batch.quantity, needed);
          batch.quantity -= take;
          needed -= take;
          await manager.save(batch);
        }

        if (needed > 0) {
          // الـ throw بيلغي الـ transaction كلها
          throw new BadRequestException(
            `المخزون الصالح من ${item.drug.name} مش كفاية (ناقص ${needed})`,
          );
        }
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