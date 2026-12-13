import { ConflictException, Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, ILike, Repository } from 'typeorm';
import { Patient } from './patient.entity';
import { CreatePatientDto } from './dto/create-patient.dto';

@Injectable()
export class PatientsService implements OnModuleInit {
  constructor(
    @InjectRepository(Patient) private repo: Repository<Patient>,
    private dataSource: DataSource,
  ) {}

  // بيعمل عدّاد الـ MRN لو مش موجود
  async onModuleInit() {
    await this.dataSource.query('CREATE SEQUENCE IF NOT EXISTS mrn_seq START 1');
  }

  async create(dto: CreatePatientDto) {
    if (dto.nationalId) {
      const exists = await this.repo.findOne({
        where: { nationalId: dto.nationalId },
      });
      if (exists) {
        throw new ConflictException('الرقم القومي مسجّل بالفعل لمريض آخر');
      }
    }

    return this.dataSource.transaction(async (manager) => {
      const rows: { nextval: string }[] = await manager.query(
        "SELECT nextval('mrn_seq') AS nextval",
      );
      const mrn = `MRN-${String(rows[0].nextval).padStart(8, '0')}`;

      const patient = manager.create(Patient, {
        mrn,
        fullName: dto.fullName,
        nationalId: dto.nationalId ?? null,
        dob: dto.dob,
        gender: dto.gender,
        phone: dto.phone ?? null,
        address: dto.address ?? null,
        bloodType: dto.bloodType ?? null,
      });
      return manager.save(patient);
    });
  }

  findAll(search?: string) {
    const q = search?.trim();
    if (!q) {
      return this.repo.find({ order: { createdAt: 'DESC' }, take: 50 });
    }
    return this.repo.find({
      where: [
        { fullName: ILike(`%${q}%`) },
        { mrn: ILike(`%${q}%`) },
        { nationalId: ILike(`%${q}%`) },
      ],
      order: { createdAt: 'DESC' },
      take: 50,
    });
  }

  findOne(id: string) {
    return this.repo.findOne({ where: { id } });
  }
}