import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, ILike, Not, Repository } from 'typeorm';
import { Patient } from './patient.entity';
import { CreatePatientDto } from './dto/create-patient.dto';
import { changeCompany } from './change-company';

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
    if ((dto.idType ?? 'national_id') === 'national_id' && !/^\d{14}$/.test(dto.nationalId)) {
      throw new BadRequestException('الرقم القومي لازم يكون 14 رقم');
    }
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
        fullName: [dto.nameAr1, dto.nameAr2, dto.nameAr3, dto.nameAr4].map((x) => x.trim()).join(' '),
        fullNameEn: [dto.nameEn1, dto.nameEn2, dto.nameEn3, dto.nameEn4].map((x) => x.trim()).join(' '),
        nationalId: dto.nationalId,
        dob: dto.dob,
        gender: dto.gender,
        phone: dto.phone ?? null,
        address: dto.address ?? null,
        bloodType: dto.bloodType ?? null,
        isVip: dto.isVip ?? false,
        // كل مريض ليه شركة، ولو محددش يبقى "كاش"
        companyId: dto.companyId ?? (await manager.query('SELECT "id" FROM "companies" WHERE "isCash" LIMIT 1'))[0]?.id ?? null,
        photo: dto.photo ?? null,
        details: {
          nameAr: [dto.nameAr1, dto.nameAr2, dto.nameAr3, dto.nameAr4],
          nameEn: [dto.nameEn1, dto.nameEn2, dto.nameEn3, dto.nameEn4],
          idType: dto.idType ?? 'national_id',
          nationality: dto.nationality,
          referralSource: dto.referralSource,
          birthPlace: dto.birthPlace,
          maritalStatus: dto.maritalStatus,
          job: dto.job,
          homePhone: dto.homePhone,
          email: dto.email,
          notifyEmail: dto.notifyEmail ?? false,
          notifySms: dto.notifySms ?? false,
          ssn: dto.ssn,
          notes: dto.notes,
        },
      });
      return manager.save(patient);
    });
  }

  // تعديل بيانات المريض، ولو الشركة اتغيرت الأسعار بتتحدث في نفس العملية (يا كله يا ولا حاجة)
  async update(id: string, dto: CreatePatientDto) {
    if ((dto.idType ?? 'national_id') === 'national_id' && !/^\d{14}$/.test(dto.nationalId)) {
      throw new BadRequestException('الرقم القومي لازم يكون 14 رقم');
    }
    if (await this.repo.findOne({ where: { nationalId: dto.nationalId, id: Not(id) } })) {
      throw new ConflictException('الرقم القومي مسجّل بالفعل لمريض آخر');
    }

    return this.dataSource.transaction(async (manager) => {
      const patient = await manager.findOne(Patient, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!patient) throw new NotFoundException('المريض غير موجود');

      const pricing = dto.companyId && dto.companyId !== patient.companyId
        ? await changeCompany(this.dataSource, manager, id, dto.companyId)
        : null;

      const nameAr = [dto.nameAr1, dto.nameAr2, dto.nameAr3, dto.nameAr4].map((x) => x.trim());
      const nameEn = [dto.nameEn1, dto.nameEn2, dto.nameEn3, dto.nameEn4].map((x) => x.trim());
      Object.assign(patient, {
        fullName: nameAr.join(' '),
        fullNameEn: nameEn.join(' '),
        nationalId: dto.nationalId,
        dob: dto.dob,
        gender: dto.gender,
        phone: dto.phone,
        address: dto.address ?? patient.address,
        bloodType: dto.bloodType ?? patient.bloodType,
        isVip: dto.isVip ?? patient.isVip,
        companyId: dto.companyId ?? patient.companyId,
        details: {
          nameAr,
          nameEn,
          idType: dto.idType ?? 'national_id',
          nationality: dto.nationality,
          referralSource: dto.referralSource,
          birthPlace: dto.birthPlace,
          maritalStatus: dto.maritalStatus,
          job: dto.job,
          homePhone: dto.homePhone,
          email: dto.email,
          notifyEmail: dto.notifyEmail ?? false,
          notifySms: dto.notifySms ?? false,
          ssn: dto.ssn,
          notes: dto.notes,
        },
        ...(dto.photo ? { photo: dto.photo } : {}),
      });
      await manager.save(patient);
      return { id, mrn: patient.mrn, pricing };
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
        { fullNameEn: ILike(`%${q}%`) },
        { phone: ILike(`%${q}%`) },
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