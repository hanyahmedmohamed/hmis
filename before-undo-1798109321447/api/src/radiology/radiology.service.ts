import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { promises as fs } from 'fs';
import { join } from 'path';
import { DataSource, Repository } from 'typeorm';
import { cancelOrderCharge, chargeOrder } from '../billing/encounter';
import { DoctorsService } from '../doctors/doctors.service';
import { PatientsService } from '../patients/patients.service';
import { CreateRadOrderDto } from './dto/create-rad-order.dto';
import { ReportDto } from './dto/report.dto';
import {
  RadiologyImage,
  RadiologyOrder,
  RadOrderStatus,
} from './radiology.entity';
import { modalityOf } from './modality';

export const UPLOAD_DIR = join(process.cwd(), 'uploads', 'radiology');

@Injectable()
export class RadiologyService {
  constructor(
    @InjectRepository(RadiologyOrder) private orders: Repository<RadiologyOrder>,
    @InjectRepository(RadiologyImage) private images: Repository<RadiologyImage>,
    private patientsService: PatientsService,
    private doctorsService: DoctorsService,
    private dataSource: DataSource,
  ) {}

  async createOrder(dto: CreateRadOrderDto, by: string) {
    const patient = await this.patientsService.findOne(dto.patientId);
    if (!patient) throw new NotFoundException('المريض غير موجود');
    const doctor = await this.doctorsService.findOne(dto.doctorId);
    return this.dataSource.transaction(async (m) => {
      const [svc] = await m.query(`SELECT "id", "name", "category" FROM "price_list" WHERE "id" = $1 AND "category" = 'أشعة'`, [dto.serviceId]);
      if (!svc) throw new BadRequestException('اختار خدمة أشعة من قايمة الأسعار');
      const order = await m.save(m.create(RadiologyOrder, {
        patient,
        doctor,
        modality: modalityOf(svc.name),
        bodyPart: svc.name,
        clinicalNotes: dto.clinicalNotes ?? null,
      }));
      await m.query('UPDATE "radiology_orders" SET "serviceId" = $2 WHERE "id" = $1', [order.id, svc.id]);
      await chargeOrder(this.dataSource, m, patient.id, svc, { radOrderId: order.id }, by);
      return order;
    });
  }

  findOrders(status?: string) {
    return this.orders.find({
      where: { released: true, ...(status ? { status: status as RadOrderStatus } : {}) },
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  async findOrder(id: string) {
    const order = await this.orders.findOne({ where: { id } });
    if (!order) throw new NotFoundException('الطلب غير موجود');
    return order;
  }

  async addImage(orderId: string, file: Express.Multer.File) {
    const order = await this.findOrder(orderId);
    if (order.status !== RadOrderStatus.Ordered) {
      await fs.unlink(file.path).catch(() => undefined);
      throw new BadRequestException('الطلب مش في حالة انتظار');
    }
    await this.images.save(
      this.images.create({
        order,
        storedName: file.filename,
        originalName: file.originalname.slice(0, 200),
        mimeType: file.mimetype,
        size: file.size,
      }),
    );
    return this.findOrder(orderId);
  }

  async getImageFile(imageId: string) {
    const img = await this.images.findOne({ where: { id: imageId } });
    if (!img) throw new NotFoundException('الصورة غير موجودة');
    return { path: join(UPLOAD_DIR, img.storedName), image: img };
  }

  async report(id: string, dto: ReportDto, by: string) {
    const order = await this.findOrder(id);
    if (order.status !== RadOrderStatus.Ordered) {
      throw new BadRequestException('الطلب مش في حالة انتظار');
    }
    if (order.images.length === 0) {
      throw new BadRequestException('ارفع صورة واحدة على الأقل قبل التقرير');
    }
    order.findings = dto.findings;
    order.impression = dto.impression;
    order.reportedBy = by;
    order.reportedAt = new Date();
    order.status = RadOrderStatus.Reported;
    return this.orders.save(order);
  }

  async cancel(id: string) {
    const order = await this.findOrder(id);
    if (order.status !== RadOrderStatus.Ordered) {
      throw new BadRequestException('مينفعش تلغي طلب اتنفّذ أو اتلغى');
    }
    order.status = RadOrderStatus.Cancelled;
    return this.dataSource.transaction(async (m) => {
      await cancelOrderCharge(m, 'radOrderId', id);
      return m.save(order);
    });
  }
}