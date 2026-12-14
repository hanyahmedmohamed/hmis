import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { User } from '../users/user.entity';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { SetScheduleDto } from './dto/set-schedule.dto';
import { Employee, WorkSchedule } from './employee.entity';

@Injectable()
export class EmployeesService {
  constructor(
    @InjectRepository(Employee) private repo: Repository<Employee>,
    @InjectRepository(User) private users: Repository<User>,
    private dataSource: DataSource,
  ) {}

  async create(dto: CreateEmployeeDto) {
    if (await this.repo.findOne({ where: { code: dto.code } })) {
      throw new ConflictException('الكود الوظيفي مستخدم بالفعل');
    }
    let user: User | null = null;
    if (dto.userId) {
      user = await this.users.findOne({ where: { id: dto.userId } });
      if (!user) throw new NotFoundException('المستخدم غير موجود');
      const linked = await this.repo.findOne({
        where: { user: { id: user.id } },
      });
      if (linked) throw new ConflictException('المستخدم مربوط بموظف آخر');
    }
    return this.repo.save(
      this.repo.create({
        code: dto.code,
        fullName: dto.fullName,
        department: dto.department,
        jobTitle: dto.jobTitle,
        user,
      }),
    );
  }

  findAll() {
    return this.repo.find({ order: { fullName: 'ASC' } });
  }

  async findOne(id: string) {
    const e = await this.repo.findOne({ where: { id } });
    if (!e) throw new NotFoundException('الموظف غير موجود');
    return e;
  }

  async setActive(id: string, isActive: boolean) {
    await this.findOne(id);
    await this.repo.update(id, { isActive });
    return this.findOne(id);
  }

  // استبدال الجدول كله في transaction
  async setSchedule(id: string, dto: SetScheduleDto) {
    await this.findOne(id);
    const days = new Set(dto.days.map((d) => d.dayOfWeek));
    if (days.size !== dto.days.length) {
      throw new BadRequestException('يوم مكرر في الجدول');
    }
   for (const d of dto.days) {
      if (d.endTime === d.startTime) {
        throw new BadRequestException('وقت النهاية مينفعش يساوي وقت البداية');
      }
    }
    await this.dataSource.transaction(async (m) => {
      await m.delete(WorkSchedule, { employee: { id } });
      for (const d of dto.days) {
        await m.save(m.create(WorkSchedule, { ...d, employee: { id } }));
      }
    });
    return this.findOne(id);
  }

   async setOvertime(id: string, enabled: boolean) {
    await this.findOne(id);
    await this.repo.update(id, { overtimeEnabled: enabled });
    return this.findOne(id);
  }
}