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
import { ChecklistDto } from './dto/checklist.dto';
import { CreateSurgeryDto } from './dto/create-surgery.dto';
import { CreateTheatreDto } from './dto/create-theatre.dto';
import {
  Surgery,
  SurgeryStatus,
  Theatre,
  TheatreStatus,
} from './surgery.entity';

@Injectable()
export class SurgeryService {
  constructor(
    @InjectRepository(Surgery) private surgeries: Repository<Surgery>,
    @InjectRepository(Theatre) private theatres: Repository<Theatre>,
    private patientsService: PatientsService,
    private doctorsService: DoctorsService,
    private dataSource: DataSource,
  ) {}

  // ---------- الغرف ----------

  async createTheatre(dto: CreateTheatreDto) {
    const exists = await this.theatres.findOne({ where: { name: dto.name } });
    if (exists) throw new ConflictException('اسم الغرفة مستخدم بالفعل');
    return this.theatres.save(this.theatres.create({ name: dto.name }));
  }

  findTheatres() {
    return this.theatres.find({ order: { name: 'ASC' } });
  }

  // ---------- الحجز ----------

  async create(dto: CreateSurgeryDto) {
    const patient = await this.patientsService.findOne(dto.patientId);
    if (!patient) throw new NotFoundException('المريض غير موجود');
    const surgeon = await this.doctorsService.findOne(dto.surgeonId);

    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (startsAt.getTime() <= Date.now()) {
      throw new BadRequestException('لازم الموعد يكون في المستقبل');
    }
    if (endsAt <= startsAt) {
      throw new BadRequestException('وقت النهاية لازم يكون بعد البداية');
    }

    return this.dataSource.transaction(async (manager) => {
      // قفل على الغرفة والجرّاح عشان حجزين متزامنين ميعدّوش الفحص
      const theatre = await manager
        .getRepository(Theatre)
        .createQueryBuilder('t')
        .setLock('pessimistic_write')
        .where('t.id = :id', { id: dto.theatreId })
        .getOne();
      if (!theatre) throw new NotFoundException('الغرفة غير موجودة');
      if (theatre.status !== TheatreStatus.Active) {
        throw new BadRequestException('الغرفة في صيانة');
      }
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        surgeon.id,
      ]);

      const overlap = (col: 'theatreId' | 'surgeonId', id: string) =>
        manager
          .getRepository(Surgery)
          .createQueryBuilder('s')
          .where(`s.${col} = :id`, { id })
          .andWhere('s.status IN (:...st)', {
            st: [SurgeryStatus.Scheduled, SurgeryStatus.InProgress],
          })
          .andWhere('s.startsAt < :endsAt AND s.endsAt > :startsAt', {
            startsAt,
            endsAt,
          })
          .getCount();

      if ((await overlap('theatreId', theatre.id)) > 0) {
        throw new ConflictException('الغرفة محجوزة في الوقت ده');
      }
      if ((await overlap('surgeonId', surgeon.id)) > 0) {
        throw new ConflictException('الجرّاح عنده عملية في نفس الوقت');
      }

      return manager.save(
        manager.create(Surgery, {
          patient,
          surgeon,
          theatre,
          procedure: dto.procedure,
          startsAt,
          endsAt,
          anesthesia: dto.anesthesia,
        }),
      );
    });
  }

  findAll() {
    return this.surgeries.find({ order: { startsAt: 'ASC' }, take: 100 });
  }

  private async get(id: string) {
    const s = await this.surgeries.findOne({ where: { id } });
    if (!s) throw new NotFoundException('العملية غير موجودة');
    return s;
  }

  // ---------- قائمة الفحص ----------

  async setChecklist(id: string, dto: ChecklistDto) {
    const s = await this.get(id);
    if (s.status !== SurgeryStatus.Scheduled) {
      throw new BadRequestException('العملية مش في حالة مجدولة');
    }
    Object.assign(s, dto);
    return this.surgeries.save(s);
  }

  // ---------- تغيير الحالة ----------

  async start(id: string) {
    const s = await this.get(id);
    if (s.status !== SurgeryStatus.Scheduled) {
      throw new BadRequestException('العملية مش في حالة مجدولة');
    }
    if (
      !(s.checkIdentity && s.checkConsent && s.checkFasting && s.checkSiteMarked)
    ) {
      throw new BadRequestException('قائمة الفحص قبل العملية مش مكتملة');
    }
    s.status = SurgeryStatus.InProgress;
    return this.surgeries.save(s);
  }

  async complete(id: string, notes?: string) {
    const s = await this.get(id);
    if (s.status !== SurgeryStatus.InProgress) {
      throw new BadRequestException('العملية مش شغالة');
    }
    s.status = SurgeryStatus.Completed;
    s.notes = notes ?? null;
    return this.surgeries.save(s);
  }

  async cancel(id: string) {
    const s = await this.get(id);
    if (s.status !== SurgeryStatus.Scheduled) {
      throw new BadRequestException('مينفعش تلغي عملية بدأت أو خلصت');
    }
    s.status = SurgeryStatus.Cancelled;
    return this.surgeries.save(s);
  }
}