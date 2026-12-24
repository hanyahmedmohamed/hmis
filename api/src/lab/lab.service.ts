import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { cancelOrderCharge, chargeOrder } from '../billing/encounter';
import { DoctorsService } from '../doctors/doctors.service';
import { PatientsService } from '../patients/patients.service';
import { CreateLabOrderDto } from './dto/create-lab-order.dto';
import { CreateTestDto } from './dto/create-test.dto';
import { LabOrder, LabOrderItem, LabOrderStatus, LabTest } from './lab.entity';

@Injectable()
export class LabService {
  constructor(
    @InjectRepository(LabTest) private tests: Repository<LabTest>,
    @InjectRepository(LabOrder) private orders: Repository<LabOrder>,
    private patientsService: PatientsService,
    private doctorsService: DoctorsService,
    private dataSource: DataSource,
  ) {}

  // ---------- كتالوج التحاليل ----------

  async createTest(dto: CreateTestDto) {
    if (
      dto.refMin !== undefined &&
      dto.refMax !== undefined &&
      dto.refMin > dto.refMax
    ) {
      throw new BadRequestException('الحد الأدنى أكبر من الحد الأقصى');
    }
    const exists = await this.tests.findOne({ where: { name: dto.name } });
    if (exists) throw new ConflictException('التحليل موجود بالفعل');
    return this.tests.save(
      this.tests.create({
        name: dto.name,
        unit: dto.unit ?? '',
        refMin: dto.refMin !== undefined ? String(dto.refMin) : null,
        refMax: dto.refMax !== undefined ? String(dto.refMax) : null,
      }),
    );
  }

  findTests() {
    return this.tests.find({ order: { name: 'ASC' } });
  }

  // ---------- الطلبات ----------

  async createOrder(dto: CreateLabOrderDto, by: string) {
    const patient = await this.patientsService.findOne(dto.patientId);
    if (!patient) throw new NotFoundException('المريض غير موجود');
    const doctor = await this.doctorsService.findOne(dto.doctorId);

    const tests = await this.tests.find({ where: { id: In(dto.testIds) } });
    if (tests.length !== dto.testIds.length) {
      throw new NotFoundException('تحليل غير موجود في الطلب');
    }

    // طلب لكل تحليل، عشان كل واحد يتحاسب ويتلغي لوحده
    return this.dataSource.transaction(async (m) => {
      const created: LabOrder[] = [];
      for (const test of tests) {
        const [svc] = await m.query(
          `SELECT s."id", s."name", s."category" FROM "price_list" s
           WHERE s."id" = (SELECT "serviceId" FROM "lab_tests" WHERE "id" = $1) OR (s."name" = $2 AND s."category" = 'تحاليل')
           ORDER BY (s."id" = (SELECT "serviceId" FROM "lab_tests" WHERE "id" = $1)) DESC NULLS LAST LIMIT 1`,
          [test.id, test.name]);
        if (!svc) throw new BadRequestException(`التحليل "${test.name}" مالوش سعر في قايمة الأسعار`);
        const order = await m.save(m.create(LabOrder, { patient, doctor, items: [m.create(LabOrderItem, { test })] }));
        await chargeOrder(this.dataSource, m, patient.id, svc, { labOrderId: order.id }, by);
        created.push(order);
      }
      return created;
    });
  }

  findOrders(status?: string) {
    return this.orders.find({
      where: { released: true, ...(status ? { status: status as LabOrderStatus } : {}) },
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  // تسجيل نتيجة تحليل واحد، والطلب يتقفل لما كل تحاليله يخلصوا
  async enterResult(itemId: string, value: number, enteredBy: string) {
    return this.dataSource.transaction(async (manager) => {
      const item = await manager
        .getRepository(LabOrderItem)
        .createQueryBuilder('i')
        .setLock('pessimistic_write')
        .where('i.id = :id', { id: itemId })
        .getOne();
      if (!item) throw new NotFoundException('التحليل غير موجود');

      const full = await manager.findOneOrFail(LabOrderItem, {
        where: { id: itemId },
        relations: { order: true },
      });
      if (full.order.status !== LabOrderStatus.Ordered) {
        throw new BadRequestException('الطلب مش في حالة انتظار');
      }
      if (full.value !== null) {
        throw new ConflictException('النتيجة اتسجّلت قبل كده');
      }

      const min = full.test.refMin !== null ? Number(full.test.refMin) : null;
      const max = full.test.refMax !== null ? Number(full.test.refMax) : null;
      const abnormal =
        (min !== null && value < min) || (max !== null && value > max);

      await manager.update(LabOrderItem, itemId, {
        value: String(value),
        refMin: full.test.refMin,
        refMax: full.test.refMax,
        abnormal,
        resultAt: new Date(),
        enteredBy,
      });

      // لو مفيش تحاليل فاضلة بدون نتيجة، الطلب يبقى completed
      const pending = await manager
        .getRepository(LabOrderItem)
        .createQueryBuilder('i')
        .where('i.orderId = :o', { o: full.order.id })
        .andWhere('i.value IS NULL')
        .getCount();
      if (pending === 0) {
        await manager.update(LabOrder, full.order.id, {
          status: LabOrderStatus.Completed,
        });
      }

      return manager.findOneOrFail(LabOrder, { where: { id: full.order.id } });
    });
  }

  async cancelOrder(id: string) {
    const order = await this.orders.findOne({ where: { id } });
    if (!order) throw new NotFoundException('الطلب غير موجود');
    if (order.status !== LabOrderStatus.Ordered) {
      throw new BadRequestException('مينفعش تلغي طلب اتنفّذ أو اتلغى');
    }
    order.status = LabOrderStatus.Cancelled;
    return this.dataSource.transaction(async (m) => {
      await cancelOrderCharge(m, 'labOrderId', id);
      return m.save(order);
    });
  }
}