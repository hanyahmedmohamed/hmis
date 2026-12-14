import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { cairoDate, computeAttendance, ShiftDef } from '../common/attendance';
import { EmployeesService } from '../employees/employees.service';
import { Employee } from '../employees/employee.entity';
import { Attendance, OvertimeStatus } from './attendance.entity';
import { EditAttendanceDto } from './dto/edit.dto';

const DAY_MS = 86_400_000;
const OVERTIME_AFTER = 60; // دقيقة بعد نهاية الوردية (قابلة للتغيير لاحقاً)

@Injectable()
export class AttendanceService {
  constructor(
    @InjectRepository(Attendance) private repo: Repository<Attendance>,
    private employees: EmployeesService,
  ) {}

  // يلاقي وردية الموظف اللي تخص لحظة الدخول:
  // وردية اليوم، أو وردية امبارح لو بتعدّي منتصف الليل وما خلصتش
  private findShift(emp: Employee, at: Date): { shift: ShiftDef; shiftDate: string } {
    const today = cairoDate(at);
    const yesterday = cairoDate(new Date(at.getTime() - DAY_MS));

    const todayShift = emp.schedule.find((s) => s.dayOfWeek === today.dayOfWeek);
    const yShift = emp.schedule.find((s) => s.dayOfWeek === yesterday.dayOfWeek);

    const toMin = (t: string) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };
    const nowMin = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(at);
    const mins =
      Number(nowMin.find((p) => p.type === 'hour')?.value) * 60 +
      Number(nowMin.find((p) => p.type === 'minute')?.value);

    // وردية امبارح الليلية لسه شغالة
    if (yShift && toMin(yShift.endTime) < toMin(yShift.startTime) && mins < toMin(yShift.endTime) + OVERTIME_AFTER) {
      return { shift: yShift, shiftDate: yesterday.date };
    }
    if (todayShift) return { shift: todayShift, shiftDate: today.date };
    throw new BadRequestException('مفيش وردية للموظف في اليوم ده');
  }

  async checkIn(employeeId: string, by: string) {
    const emp = await this.employees.findOne(employeeId);
    if (!emp.isActive) throw new BadRequestException('الموظف غير مفعّل');
    const now = new Date();
    const { shift, shiftDate } = this.findShift(emp, now);

    if (await this.repo.findOne({ where: { employee: { id: emp.id }, shiftDate } })) {
      throw new ConflictException('الحضور متسجّل قبل كده لوردية اليوم');
    }
    const calc = computeAttendance(shift, shiftDate, now, null, emp.overtimeEnabled, OVERTIME_AFTER);
    return this.repo.save(
      this.repo.create({
        employee: emp,
        shiftDate,
        checkIn: now,
        lateMinutes: calc.lateMinutes,
        recordedBy: by,
      }),
    );
  }

  async checkOut(employeeId: string) {
    const emp = await this.employees.findOne(employeeId);
    const open = await this.repo
      .createQueryBuilder('a')
      .leftJoinAndSelect('a.employee', 'e')
      .where('e.id = :id', { id: emp.id })
      .andWhere('a.checkOut IS NULL')
      .orderBy('a.checkIn', 'DESC')
      .getOne();
    if (!open) throw new BadRequestException('مفيش حضور مفتوح للموظف');
    return this.recalc(open, open.checkIn, new Date(), emp);
  }

  private async recalc(rec: Attendance, checkIn: Date, checkOut: Date | null, emp: Employee) {
    const dow = new Date(rec.shiftDate + 'T12:00:00Z').getUTCDay();
    const shift = emp.schedule.find((s) => s.dayOfWeek === dow);
    if (!shift) throw new BadRequestException('جدول الوردية اتغيّر ومفيش وردية لليوم ده');
    const c = computeAttendance(shift, rec.shiftDate, checkIn, checkOut, emp.overtimeEnabled, OVERTIME_AFTER);
    rec.checkIn = checkIn;
    rec.checkOut = checkOut;
    rec.lateMinutes = c.lateMinutes;
    rec.earlyLeaveMinutes = c.earlyLeaveMinutes;
    rec.overtimeMinutes = c.overtimeMinutes;
    rec.overtimeStatus = c.overtimeMinutes > 0 ? OvertimeStatus.Pending : OvertimeStatus.None;
    return this.repo.save(rec);
  }

  list(from?: string, to?: string, employeeId?: string) {
    const qb = this.repo.createQueryBuilder('a').leftJoinAndSelect('a.employee', 'e')
      .orderBy('a.shiftDate', 'DESC').addOrderBy('a.checkIn', 'DESC').take(300);
    if (from) qb.andWhere('a.shiftDate >= :from', { from });
    if (to) qb.andWhere('a.shiftDate <= :to', { to });
    if (employeeId) qb.andWhere('e.id = :eid', { eid: employeeId });
    return qb.getMany();
  }

  // تصحيح سجل (بصلاحية attendance.edit)، وبيرجّع الإضافي للانتظار
  async edit(id: string, dto: EditAttendanceDto, by: string) {
    const rec = await this.repo.findOne({ where: { id } });
    if (!rec) throw new NotFoundException('السجل غير موجود');
    const emp = await this.employees.findOne(rec.employee.id);
    const ci = dto.checkIn ? new Date(dto.checkIn) : rec.checkIn;
    const co = dto.checkOut ? new Date(dto.checkOut) : rec.checkOut;
    if (co && co <= ci) throw new BadRequestException('الانصراف لازم يكون بعد الحضور');
    rec.editedBy = by;
    return this.recalc(rec, ci, co, emp);
  }

  async decideOvertime(id: string, approve: boolean) {
    const rec = await this.repo.findOne({ where: { id } });
    if (!rec) throw new NotFoundException('السجل غير موجود');
    if (rec.overtimeStatus !== OvertimeStatus.Pending) {
      throw new BadRequestException('مفيش إضافي معلّق على السجل ده');
    }
    rec.overtimeStatus = approve ? OvertimeStatus.Approved : OvertimeStatus.Rejected;
    return this.repo.save(rec);
  }
}