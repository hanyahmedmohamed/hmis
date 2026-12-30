import { BadRequestException, Controller, ForbiddenException, Get, NotFoundException, Param, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsIn, IsOptional, IsUUID, Matches } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { REPORTS, Where } from './definitions';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const LIMIT = 5000;

export class ReportQuery {
  @IsOptional() @Matches(DAY) from?: string;
  @IsOptional() @Matches(DAY) to?: string;
  @IsOptional() @IsIn(['M', 'F']) gender?: string;
  @IsOptional() @IsUUID() companyId?: string;
  @IsOptional() @IsUUID() patientId?: string;
}

type U = { user: { role: Role; roles: Role[] } };

@Controller('patient-reports')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles(Role.Admin, Role.Doctor, Role.Nurse, Role.Receptionist)
export class PatientReportsController {
  constructor(private db: DataSource) {}

  // التقارير المسموحة لدور المستخدم + قايمة الشركات للفلتر
  @Get()
  async options(@Req() req: U) {
    const reports = Object.entries(REPORTS)
      .filter(([, r]) => r.roles.some((x) => req.user.roles.includes(x)))
      .map(([key, r]) => ({ key, title: r.title, filters: r.filters }));
    const companies = await this.db.query('SELECT "id", "name" FROM "companies" ORDER BY "name"');
    return { reports, companies };
  }

  @Get(':key')
  async run(@Param('key') key: string, @Query() q: ReportQuery, @Req() req: U) {
    const report = Object.hasOwn(REPORTS, key) ? REPORTS[key] : undefined;
    if (!report) throw new NotFoundException('التقرير غير موجود');
    if (!report.roles.some((x) => req.user.roles.includes(x))) throw new ForbiddenException('التقرير ده مش متاح لدورك');
    if (report.filters.includes('patient') && !q.patientId) throw new BadRequestException('اختار المريض الأول');

    const where = new Where(q);
    const rows: Record<string, unknown>[] = await this.db.query(
      `SELECT * FROM (${report.sql(where)}) report LIMIT ${LIMIT + 1}`,
      where.params,
    );
    return { rows: rows.slice(0, LIMIT), truncated: rows.length > LIMIT };
  }
}
