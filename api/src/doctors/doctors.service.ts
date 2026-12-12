import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Role } from '../users/role.enum';
import { UsersService } from '../users/users.service';
import { CreateDoctorDto } from './dto/create-doctor.dto';
import { DoctorSchedule } from './doctor-schedule.entity';
import { Doctor } from './doctor.entity';

@Injectable()
export class DoctorsService {
  constructor(
    @InjectRepository(Doctor) private repo: Repository<Doctor>,
    private usersService: UsersService,
    private dataSource: DataSource,
  ) {}

  async create(dto: CreateDoctorDto) {
    // بيعمل حساب الدخول بدور doctor (وبيرفض الإيميل المكرر)
    const user = await this.usersService.create({
      email: dto.email,
      fullName: dto.fullName,
      password: dto.password,
      role: Role.Doctor,
    });

    const doctor = this.repo.create({
      user: { id: user.id },
      specialization: dto.specialization,
      slotMinutes: dto.slotMinutes ?? 30,
      schedules: (dto.schedules ?? []).map((s) =>
        this.dataSource.manager.create(DoctorSchedule, s),
      ),
    });
    const saved = await this.repo.save(doctor);
    return this.findOne(saved.id);
  }

  findAll() {
    return this.repo.find({
      relations: { schedules: true },
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string) {
    const doctor = await this.repo.findOne({
      where: { id },
      relations: { schedules: true },
    });
    if (!doctor) throw new NotFoundException('الدكتور غير موجود');
    return doctor;
  }
}