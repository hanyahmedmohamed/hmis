import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { IsInt, Max, Min } from 'class-validator';
import { Repository } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Employee } from '../employees/employee.entity';
import { Permission } from '../users/permission.enum';
import { computePay } from './payroll';
import { ReportController } from './report.controller';

export class SalaryDto {
  @IsInt()
  @Min(0)
  @Max(10_000_000)
  baseSalary: number;
}

@Controller('payroll')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class PayrollController {
  constructor(
    @InjectRepository(Employee) private employees: Repository<Employee>,
    private report: ReportController,
  ) {}

  @Get()
  @RequirePermissions(Permission.PayrollManage)
  async monthly(@Query('month') month: string) {
    const rows = await this.report.monthly(month);
    const salaries = await this.employees.find({ select: { id: true, baseSalary: true } });
    return rows.map((r) => ({
      ...r,
      ...computePay(salaries.find((s) => s.id === r.employeeId)?.baseSalary ?? 0, r),
    }));
  }

  @Patch(':id/salary')
  @RequirePermissions(Permission.PayrollManage)
  async setSalary(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SalaryDto) {
    await this.employees.update(id, { baseSalary: dto.baseSalary });
    return { id, baseSalary: dto.baseSalary };
  }
}
