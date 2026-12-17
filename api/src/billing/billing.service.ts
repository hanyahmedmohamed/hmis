import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Appointment } from '../appointments/appointment.entity';
import { PatientsService } from '../patients/patients.service';
import { AddPaymentDto } from './dto/add-payment.dto';
import { CreateInvoiceDto } from './dto/create-invoice.dto';
import { fromCents, toCents } from '../common/rules';
import {
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  Payment,
} from './invoice.entity';

// الحسابات بالقرش (أرقام صحيحة) عشان نتجنب أخطاء الكسور


@Injectable()
export class BillingService implements OnModuleInit {
  constructor(
    @InjectRepository(Invoice) private repo: Repository<Invoice>,
    private patientsService: PatientsService,
    private dataSource: DataSource,
  ) {}

  // عدّاد رقم الفاتورة
  async onModuleInit() {
    await this.dataSource.query(
      'CREATE SEQUENCE IF NOT EXISTS invoice_seq START 1',
    );
  }

  async create(dto: CreateInvoiceDto) {
    const patient = await this.patientsService.findOne(dto.patientId);
    if (!patient) throw new NotFoundException('المريض غير موجود');

    return this.dataSource.transaction(async (manager) => {
      let appointment: Appointment | null = null;
      if (dto.appointmentId) {
        appointment = await manager.findOne(Appointment, {
          where: { id: dto.appointmentId },
        });
        if (!appointment) throw new NotFoundException('الموعد غير موجود');
      }

      const rows: { nextval: string }[] = await manager.query(
        "SELECT nextval('invoice_seq') AS nextval",
      );
      const number = `INV-${String(rows[0].nextval).padStart(8, '0')}`;

      // الإجمالي بيتحسب هنا في الباك إند مش من الفرونت
      const totalCents = dto.items.reduce(
        (sum, i) => sum + i.quantity * toCents(i.unitPrice),
        0,
      );

      const [insurer] = await manager.query(
        'SELECT i."name", i."coverage" FROM "patients" p JOIN "insurers" i ON i."id" = p."insurerId" WHERE p."id" = $1',
        [dto.patientId],
      );
      const shareCents = Math.round((totalCents * (insurer?.coverage ?? 0)) / 100);

      const invoice = manager.create(Invoice, {
        number,
        patient,
        appointment,
        total: fromCents(totalCents), insurerName: insurer?.name ?? null, insurerShare: fromCents(shareCents),
        paid: '0.00',
        status: totalCents > 0 && shareCents === totalCents ? InvoiceStatus.Paid : InvoiceStatus.Unpaid,
        items: dto.items.map((i) =>
          manager.create(InvoiceItem, {
            description: i.description,
            quantity: i.quantity,
            unitPrice: i.unitPrice.toFixed(2),
          }),
        ),
      });
      const saved = await manager.save(invoice);
      return manager.findOneOrFail(Invoice, { where: { id: saved.id } });
    });
  }

  findAll(patientId?: string) {
    return this.repo.find({
      where: patientId ? { patient: { id: patientId } } : {},
      order: { createdAt: 'DESC' },
      take: 100,
    });
  }

  async findOne(id: string) {
    const invoice = await this.repo.findOne({ where: { id } });
    if (!invoice) throw new NotFoundException('الفاتورة غير موجودة');
    return invoice;
  }

  async addPayment(id: string, dto: AddPaymentDto) {
    return this.dataSource.transaction(async (manager) => {
      // قفل على صف الفاتورة عشان دفعتين في نفس اللحظة ميعدّوش الحد
      const invoice = await manager
        .getRepository(Invoice)
        .createQueryBuilder('i')
        .setLock('pessimistic_write')
        .where('i.id = :id', { id })
        .getOne();
      if (!invoice) throw new NotFoundException('الفاتورة غير موجودة');
      if (invoice.status === InvoiceStatus.Void) {
        throw new BadRequestException('الفاتورة ملغية');
      }

      const due = toCents(invoice.total) - toCents(invoice.insurerShare); const remaining = due - toCents(invoice.paid);
      const amount = toCents(dto.amount);
      if (remaining <= 0) {
        throw new BadRequestException('الفاتورة مدفوعة بالكامل');
      }
      if (amount > remaining) {
        throw new BadRequestException(
          `المبلغ أكبر من المتبقي (${fromCents(remaining)})`,
        );
      }

      await manager.save(
        manager.create(Payment, {
          invoice: { id: invoice.id },
          amount: fromCents(amount),
          method: dto.method ?? 'cash',
        }),
      );

      const newPaid = toCents(invoice.paid) + amount;
      invoice.paid = fromCents(newPaid);
      invoice.status =
        newPaid >= due
          ? InvoiceStatus.Paid
          : InvoiceStatus.Partial;
      await manager.update(Invoice, invoice.id, {
        paid: invoice.paid,
        status: invoice.status,
      });

      return manager.findOneOrFail(Invoice, { where: { id: invoice.id } });
    });
  }
}
