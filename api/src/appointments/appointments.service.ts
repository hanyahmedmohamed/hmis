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
import { Appointment, AppointmentStatus } from './appointment.entity';
import { CreateAppointmentDto } from './dto/create-appointment.dto';

// بنحسب اليوم والساعة بتوقيت مصر
const TZ = 'Africa/Cairo';

function cairoParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const dayMap: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  const hh = Number(get('hour'));
  const mm = Number(get('minute'));
  return { dayOfWeek: dayMap[get('weekday')], minutes: hh * 60 + mm };
}

function toMinutes(time: string) {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

@Injectable()
export class AppointmentsService {
  constructor(
    @InjectRepository(Appointment) private repo: Repository<Appointment>,
    private doctorsService: DoctorsService,
    private patientsService: PatientsService,
    private dataSource: DataSource,
  ) {}

  async create(dto: CreateAppointmentDto, booking: Record<string, unknown> | null = null) {
    const patient = await this.patientsService.findOne(dto.patientId);
    if (!patient) throw new NotFoundException('المريض غير موجود');

    const doctor = await this.doctorsService.findOne(dto.doctorId);

    const startsAt = new Date(dto.startsAt);
    if (startsAt.getTime() <= Date.now()) {
      throw new BadRequestException('لازم الموعد يكون في المستقبل');
    }
    const endsAt = new Date(startsAt.getTime() + doctor.slotMinutes * 60_000);

    const [leave] = await this.dataSource.query(
      `SELECT 1 AS "x" FROM "doctor_leaves" WHERE "doctorId" = $1 AND ($2::timestamptz AT TIME ZONE 'Africa/Cairo')::date BETWEEN "fromDate" AND "toDate" LIMIT 1`,
      [dto.doctorId, startsAt]);
    if (leave) throw new BadRequestException('الدكتور معتذر في اليوم ده');

    // 1) الموعد جوه جدول الدكتور؟
    const start = cairoParts(startsAt);
    const end = cairoParts(endsAt);
    const slot = doctor.schedules.find(
      (s) =>
        s.dayOfWeek === start.dayOfWeek &&
        start.minutes >= toMinutes(s.startTime) &&
        end.minutes <= toMinutes(s.endTime) &&
        end.dayOfWeek === start.dayOfWeek,
    );
    if (!slot) {
      throw new BadRequestException('الموعد خارج جدول شغل الدكتور');
    }

    // 2) الموعد على بداية فترة كشف؟
    const offset = start.minutes - toMinutes(slot.startTime);
    if (offset % doctor.slotMinutes !== 0) {
      throw new BadRequestException(
        `الموعد لازم يبدأ على مضاعفات ${doctor.slotMinutes} دقيقة من بداية الشغل`,
      );
    }

    // 3) منع التعارض (جوه transaction مع قفل على الدكتور)
    return this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        doctor.id,
      ]);

      const clash = await manager
        .getRepository(Appointment)
        .createQueryBuilder('a')
        .where('a.doctorId = :doctorId', { doctorId: doctor.id })
        .andWhere('a.status = :status', { status: AppointmentStatus.Booked })
        .andWhere('a.startsAt < :endsAt AND a.endsAt > :startsAt', {
          startsAt,
          endsAt,
        })
        .getCount();
      if (clash > 0) {
        throw new ConflictException('الدكتور عنده موعد في نفس الوقت');
      }

      const appointment = manager.create(Appointment, {
        patient,
        doctor,
        startsAt,
        endsAt,
        notes: dto.notes ?? null,
        booking,
      });
      return manager.save(appointment);
    });
  }

  findAll(filters: { doctorId?: string; patientId?: string }) {
    const qb = this.repo
      .createQueryBuilder('a')
      .leftJoinAndSelect('a.patient', 'patient')
      .leftJoinAndSelect('a.doctor', 'doctor')
      .leftJoinAndSelect('doctor.user', 'user')
      .orderBy('a.startsAt', 'ASC')
      .take(100);
    if (filters.doctorId) {
      qb.andWhere('doctor.id = :d', { d: filters.doctorId });
    }
    if (filters.patientId) {
      qb.andWhere('patient.id = :p', { p: filters.patientId });
    }
    return qb.getMany();
  }

  async cancel(id: string) {
    const appt = await this.repo.findOne({ where: { id } });
    if (!appt) throw new NotFoundException('الموعد غير موجود');
    if (appt.status !== AppointmentStatus.Booked) {
      throw new BadRequestException('الموعد مش محجوز، مينفعش يتلغي');
    }
    appt.status = AppointmentStatus.Cancelled;
    return this.repo.save(appt);
  }
}