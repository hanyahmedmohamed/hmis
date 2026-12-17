import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, Repository } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { cairoDate } from '../common/attendance';
import { EmployeesService } from '../employees/employees.service';
import { Permission } from '../users/permission.enum';
import { Attendance } from './attendance.entity';
import { summarize } from './report';

@Controller('attendance/report')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class ReportController {
  constructor(
    @InjectRepository(Attendance) private repo: Repository<Attendance>,
    private employees: EmployeesService, private db: DataSource,
  ) {}

  @Get()
  @RequirePermissions(Permission.AttendanceView, Permission.OvertimeApprove)
  async monthly(@Query('month') month: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '')) {
      throw new BadRequestException('month must be YYYY-MM');
    }
    const [y, m] = month.split('-').map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const records = await this.repo.find({
      where: { shiftDate: Between(`${month}-01`, `${month}-${lastDay}`) },
    });
    const today = cairoDate(new Date()).date;
    const employees = await this.employees.findAll();

    const leaves: { employeeId: string; date: string }[] = await this.db.query(
      'SELECT "employeeId", to_char("date", $$YYYY-MM-DD$$) AS "date" FROM "leaves" WHERE "date" BETWEEN $1 AND $2',
      [`${month}-01`, `${month}-${lastDay}`],
    );

    return employees
      .map((e) => ({
        employeeId: e.id,
        code: e.code,
        fullName: e.fullName,
        department: e.department,
        ...summarize(
          month,
          today,
          cairoDate(e.createdAt).date,
          e.isActive,
          e.schedule,
          records.filter((r) => r.employee.id === e.id), leaves.filter((l) => l.employeeId === e.id).map((l) => l.date),
        ),
      }))
      .filter((row) => row.presentDays > 0 || row.absentDays > 0 || leaves.some((l) => l.employeeId === row.employeeId));
  }
}


