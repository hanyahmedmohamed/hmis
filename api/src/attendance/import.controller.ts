import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsString, Matches, ValidateNested } from 'class-validator';
import { Repository } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { cairoDate, computeAttendance } from '../common/attendance';
import { Employee } from '../employees/employee.entity';
import { Permission } from '../users/permission.enum';
import { Attendance, OvertimeStatus } from './attendance.entity';

class PunchDto {
  @IsString() code: string;
  // توقيت القاهرة المحلي: YYYY-MM-DD HH:mm
  @Matches(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/) at: string;
}
export class ImportDto {
  // الحد الفعلي للطلب بيتحدد كمان من body limit (100kb افتراضياً) عشان كده الواجهة بتبعت على دفعات
  @IsArray() @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => PunchDto)
  punches: PunchDto[];
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const addDays = (d: string, n: number) =>
  new Date(Date.parse(d + 'T12:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);

// تحويل توقيت القاهرة المحلي لـ Date (مع مراعاة التوقيت الصيفي)
function cairoToDate(local: string): Date {
  const wall = Date.parse(local.replace(' ', 'T') + ':00Z');
  const offset = (ms: number) => {
    const p = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo', hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(new Date(ms));
    const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
    return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute')) - ms;
  };
  return new Date(wall - offset(wall - offset(wall)));
}

@Controller('attendance-import')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class ImportController {
  constructor(
    @InjectRepository(Attendance) private repo: Repository<Attendance>,
    @InjectRepository(Employee) private employees: Repository<Employee>,
  ) {}

  @Post()
  @RequirePermissions(Permission.AttendanceEdit)
  async import(@Body() dto: ImportDto, @Req() req: any) {
    const by: string = req.user?.username ?? 'import';
    const emps = new Map((await this.employees.find()).map((e) => [e.code, e]));
    const unknown = new Set<string>();
    const groups = new Map<string, { emp: Employee; date: string; times: Date[] }>();
    let noShift = 0;

    for (const p of dto.punches) {
      const emp = emps.get(p.code.trim());
      if (!emp) { unknown.add(p.code); continue; }
      const at = cairoToDate(p.at);
      let date = cairoDate(at).date;
      const shiftOf = (d: string) =>
        emp.schedule.find((s) => s.dayOfWeek === new Date(d + 'T12:00:00Z').getUTCDay());
      // بصمة انصراف وردية الليل بتتحسب على يوم بدايتها
      const y = shiftOf(addDays(date, -1));
      if (y && toMin(y.endTime) < toMin(y.startTime) && toMin(p.at.slice(11)) < toMin(y.endTime) + 180) {
        date = addDays(date, -1);
      }
      if (!shiftOf(date)) { noShift++; continue; }
      const key = `${emp.id}|${date}`;
      if (!groups.has(key)) groups.set(key, { emp, date, times: [] });
      groups.get(key)!.times.push(at);
    }

    let created = 0, updated = 0, skipped = 0;
    for (const { emp, date, times } of groups.values()) {
      const old = await this.repo.findOne({ where: { employee: { id: emp.id }, shiftDate: date } });
      // السجل اللي اتصحح يدوي ما بنلمسوش
      if (old?.editedBy) { skipped++; continue; }
      const all = [...times, ...(old ? [old.checkIn, old.checkOut] : [])]
        .filter((t): t is Date => !!t)
        .sort((a, b) => a.getTime() - b.getTime());
      const checkIn = all[0];
      const last = all[all.length - 1];
      // بصمتين في أقل من 5 دقايق = تكرار مش انصراف
      const checkOut = last.getTime() - checkIn.getTime() >= 5 * 60_000 ? last : null;
      if (old && old.checkIn.getTime() === checkIn.getTime()
        && old.checkOut?.getTime() === checkOut?.getTime()) { skipped++; continue; }

      const shift = emp.schedule.find((s) => s.dayOfWeek === new Date(date + 'T12:00:00Z').getUTCDay())!;
      const c = computeAttendance(shift, date, checkIn, checkOut, emp.overtimeEnabled, 60);
      await this.repo.save(this.repo.create({
        ...(old ?? { employee: emp, shiftDate: date, recordedBy: by }),
        checkIn, checkOut, ...c,
        overtimeStatus: c.overtimeMinutes > 0 ? OvertimeStatus.Pending : OvertimeStatus.None,
      }));
      old ? updated++ : created++;
    }
    return { created, updated, skipped, noShift, unknown: [...unknown] };
  }
}
