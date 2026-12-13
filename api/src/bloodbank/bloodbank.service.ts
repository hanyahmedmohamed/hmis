import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { DoctorsService } from '../doctors/doctors.service';
import { Patient } from '../patients/patient.entity';
import { PatientsService } from '../patients/patients.service';
import { AddUnitDto } from './dto/add-unit.dto';
import { CreateBloodRequestDto } from './dto/create-request.dto';
import {
  BloodRequest,
  BloodUnit,
  RequestStatus,
  UnitStatus,
} from './bloodbank.entity';

// فصائل المتبرع المسموح بيها لكل فصيلة مريض (ترتيب الأفضلية: نفس الفصيلة الأول)
const COMPATIBLE: Record<string, string[]> = {
  'O-': ['O-'],
  'O+': ['O+', 'O-'],
  'A-': ['A-', 'O-'],
  'A+': ['A+', 'A-', 'O+', 'O-'],
  'B-': ['B-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'],
  'AB-': ['AB-', 'A-', 'B-', 'O-'],
  'AB+': ['AB+', 'AB-', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-'],
};

const today = () => new Date().toISOString().slice(0, 10);

@Injectable()
export class BloodbankService {
  constructor(
    @InjectRepository(BloodUnit) private units: Repository<BloodUnit>,
    @InjectRepository(BloodRequest) private requests: Repository<BloodRequest>,
    private patientsService: PatientsService,
    private doctorsService: DoctorsService,
    private dataSource: DataSource,
  ) {}

  // ---------- فصيلة المريض ----------

  async setPatientBloodType(patientId: string, bloodType: string) {
    const patient = await this.patientsService.findOne(patientId);
    if (!patient) throw new NotFoundException('المريض غير موجود');
    if (patient.bloodType && patient.bloodType !== bloodType) {
      throw new ConflictException(
        'الفصيلة مسجّلة بقيمة مختلفة. تغييرها يحتاج مراجعة يدوية',
      );
    }
    await this.dataSource.manager.update(Patient, patientId, { bloodType });
    return this.patientsService.findOne(patientId);
  }

  // ---------- الوحدات ----------

  async addUnit(dto: AddUnitDto) {
    if (dto.expiryDate.slice(0, 10) <= today()) {
      throw new BadRequestException('تاريخ الصلاحية لازم يكون في المستقبل');
    }
    const exists = await this.units.findOne({ where: { bagNumber: dto.bagNumber } });
    if (exists) throw new ConflictException('رقم الكيس موجود بالفعل');
    return this.units.save(
      this.units.create({
        bagNumber: dto.bagNumber,
        bloodType: dto.bloodType,
        expiryDate: dto.expiryDate.slice(0, 10),
      }),
    );
  }

  // المخزون المتاح الصالح لكل فصيلة
  async findInventory() {
    const rows: { bloodType: string; count: string; nearestExpiry: string }[] =
      await this.dataSource.query(
        `SELECT "bloodType", COUNT(*) AS count, MIN("expiryDate") AS "nearestExpiry"
         FROM blood_units
         WHERE status = 'available' AND "expiryDate" > CURRENT_DATE
         GROUP BY "bloodType"`,
      );
    return rows.map((r) => ({ ...r, count: Number(r.count) }));
  }

  findUnits() {
    return this.units.find({ order: { expiryDate: 'ASC' }, take: 200 });
  }

  async discard(id: string) {
    const unit = await this.units.findOne({ where: { id } });
    if (!unit) throw new NotFoundException('الوحدة غير موجودة');
    if (unit.status === UnitStatus.Transfused) {
      throw new BadRequestException('الوحدة اتنقلت لمريض، مينفعش تتشال');
    }
    unit.status = UnitStatus.Discarded;
    unit.request = null;
    return this.units.save(unit);
  }

  // ---------- الطلبات ----------

  // الحجز: وحدات متوافقة، الأقرب صلاحية، كله أو ولا حاجة
  async createRequest(dto: CreateBloodRequestDto) {
    const patient = await this.patientsService.findOne(dto.patientId);
    if (!patient) throw new NotFoundException('المريض غير موجود');
    if (!patient.bloodType) {
      throw new BadRequestException('سجّل فصيلة دم المريض الأول');
    }
    const doctor = await this.doctorsService.findOne(dto.doctorId);
    const bloodType: string = patient.bloodType;
    const donors = COMPATIBLE[bloodType];

    return this.dataSource.transaction(async (manager) => {
      const candidates = await manager
        .getRepository(BloodUnit)
        .createQueryBuilder('u')
        .setLock('pessimistic_write')
        .where('u.status = :s', { s: UnitStatus.Available })
        .andWhere('u.expiryDate > CURRENT_DATE')
        .andWhere('u.bloodType IN (:...types)', { types: donors })
        .orderBy('u.expiryDate', 'ASC')
        .getMany();

      // نفضّل نفس الفصيلة، وبعدين الأقرب صلاحية
 candidates.sort((a, b) => {
        const same =
          Number(b.bloodType === bloodType) - Number(a.bloodType === bloodType);
        return same !== 0 ? same : a.expiryDate.localeCompare(b.expiryDate);
      });

      if (candidates.length < dto.units) {
        throw new BadRequestException(
          `الوحدات المتوافقة المتاحة ${candidates.length} فقط من ${dto.units}`,
        );
      }

      const request = await manager.save(
manager.create(BloodRequest, {
          patient,
          doctor,
          patientBloodType: bloodType,
          unitsRequested: dto.units,
          status: RequestStatus.Reserved,
        }),
      );

      for (const unit of candidates.slice(0, dto.units)) {
        unit.status = UnitStatus.Reserved;
        unit.request = request;
        await manager.save(unit);
      }
      return manager.findOneOrFail(BloodRequest, { where: { id: request.id } });
    });
  }

  findRequests() {
    return this.requests.find({ order: { createdAt: 'DESC' }, take: 100 });
  }

  // تأكيد نقل الدم
  async transfuse(id: string) {
    return this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(BloodRequest, { where: { id } });
      if (!req) throw new NotFoundException('الطلب غير موجود');
      if (req.status !== RequestStatus.Reserved) {
        throw new BadRequestException('الطلب مش محجوز');
      }
      const expired = req.units.some((u) => u.expiryDate <= today());
      if (expired) {
        throw new BadRequestException('في وحدة انتهت صلاحيتها، الغي الطلب واحجز من جديد');
      }
      for (const u of req.units) {
        await manager.update(BloodUnit, u.id, { status: UnitStatus.Transfused });
      }
      await manager.update(BloodRequest, id, { status: RequestStatus.Transfused });
      return manager.findOneOrFail(BloodRequest, { where: { id } });
    });
  }

  // إلغاء الطلب: الوحدات المحجوزة ترجع متاحة
  async cancelRequest(id: string) {
    return this.dataSource.transaction(async (manager) => {
      const req = await manager.findOne(BloodRequest, { where: { id } });
      if (!req) throw new NotFoundException('الطلب غير موجود');
      if (req.status !== RequestStatus.Reserved && req.status !== RequestStatus.Pending) {
        throw new BadRequestException('مينفعش تلغي طلب اتنفّذ أو اتلغى');
      }
      for (const u of req.units) {
        u.status = UnitStatus.Available;
        u.request = null;
        await manager.save(u);
      }
      await manager.update(BloodRequest, id, { status: RequestStatus.Cancelled });
      return manager.findOneOrFail(BloodRequest, { where: { id } });
    });
  }
}