import { BadRequestException, Body, ConflictException, Controller, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsObject } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

class FileDto {
  @IsObject() data: Record<string, any>;
}

const REQUIRED = ['code', 'firstEn', 'firstAr', 'middleEn', 'middleAr', 'lastEn', 'lastAr', 'familyEn', 'familyAr',
  'birthDate', 'gender', 'nationalId', 'nationality', 'hireDate', 'contractMonths', 'department', 'position',
  'jobType', 'dailyHours', 'leavePlan', 'manager', 'insuranceStatus'];

@Controller('employee-file')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class EmployeeFileController {
  constructor(private db: DataSource) {}

  @Get('lookups')
  @RequirePermissions(Permission.EmployeesManage)
  async lookups() {
    const names = async (type: string, column?: string) =>
      (await this.db.query(
        `SELECT title AS name FROM hr_records WHERE type = $1 AND status <> 'rejected'` +
        (column ? ` UNION SELECT "${column}" FROM employees` : '') + ` ORDER BY 1`, [type],
      )).map((r: any) => r.name);
    return {
      departments: await names('departments', 'department'),
      positions: await names('positions', 'jobTitle'),
      leavePlans: await names('leave-plans'),
      employees: await this.db.query(`SELECT id, code, "fullName" FROM employees ORDER BY "fullName"`),
    };
  }

  @Get(':id')
  @RequirePermissions(Permission.EmployeesManage)
  async one(@Param('id', ParseUUIDPipe) id: string) {
    const [e] = await this.db.query(
      `SELECT code, "fullName", department, "jobTitle", "isActive", "baseSalary", profile FROM employees WHERE id = $1`, [id]);
    if (!e) throw new BadRequestException('الموظف غير موجود');
    return {
      firstAr: e.fullName, ...e.profile, code: e.code, department: e.department,
      position: e.jobTitle, baseSalary: e.baseSalary, active: e.isActive,
    };
  }

  @Post()
  @RequirePermissions(Permission.EmployeesManage)
  create(@Body() dto: FileDto) {
    return this.save(null, dto.data);
  }

  @Put(':id')
  @RequirePermissions(Permission.EmployeesManage)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: FileDto) {
    return this.save(id, dto.data);
  }

  private async save(id: string | null, d: Record<string, any>) {
    const missing = REQUIRED.filter((k) => !String(d[k] ?? '').trim());
    if (missing.length) throw new BadRequestException('فيه حقول مطلوبة ناقصة: ' + missing.join(', '));
    if (/^مصر[ىي]$/.test(d.nationality) && !/^\d{14}$/.test(d.nationalId)) {
      throw new BadRequestException('الرقم القومى لازم يكون 14 رقم');
    }
    const fullName = [d.firstAr, d.middleAr, d.lastAr, d.familyAr].join(' ');
    const values = [String(d.code).trim(), fullName, d.department, d.position,
      d.active !== false, Math.round(Number(d.baseSalary) || 0), JSON.stringify(d)];
    try {
      return await this.db.transaction(async (m) => {
        const rows = id
          ? await m.query(`WITH u AS (UPDATE employees SET code=$1,"fullName"=$2,department=$3,"jobTitle"=$4,
              "isActive"=$5,"baseSalary"=$6,profile=$7 WHERE id=$8 RETURNING id) SELECT id FROM u`, [...values, id])
          : await m.query(`INSERT INTO employees (code,"fullName",department,"jobTitle","isActive","baseSalary",profile)
              VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`, values);
        const empId = rows[0]?.id;
        if (!empId) throw new BadRequestException('الموظف غير موجود');
        // لو وقت بداية العمل متحدد: بنعمل جدول الدوام لكل الأيام ماعدا الأجازات الأسبوعية
        if (d.startTime) {
          const [h, min] = String(d.startTime).split(':').map(Number);
          const end = (h * 60 + min + Math.round(Number(d.dailyHours) * 60)) % 1440;
          const endTime = `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
          await m.query(`DELETE FROM work_schedules WHERE "employeeId" = $1`, [empId]);
          for (let day = 0; day < 7; day++) {
            if ((d.daysOff ?? []).includes(day)) continue;
            await m.query(`INSERT INTO work_schedules ("employeeId","dayOfWeek","startTime","endTime") VALUES ($1,$2,$3,$4)`,
              [empId, day, d.startTime, endTime]);
          }
        }
        return { id: empId };
      });
    } catch (e: any) {
      if (e.code === '23505' || e.driverError?.code === '23505') throw new ConflictException('كود البصمة مستخدم قبل كده');
      throw e;
    }
  }
}
