import { BadRequestException, Body, Controller, Delete, Get, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsDateString, IsUUID, Matches } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { EmployeesService } from '../employees/employees.service';
import { Permission } from '../users/permission.enum';
import { leaveBalance, registerLeave } from './leave-balance';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class LeaveDto {
  @IsUUID()
  employeeId: string;

  @Matches(DAY) @IsDateString({ strict: true })
  from: string;

  @Matches(DAY) @IsDateString({ strict: true })
  to: string;
}

@Controller('leaves')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class LeavesController {
  constructor(private db: DataSource, private employees: EmployeesService) {}

  @Get('balance')
  @RequirePermissions(Permission.EmployeesManage)
  async balance(@Query('employeeId', ParseUUIDPipe) employeeId: string, @Query('year') year?: string) {
    await this.employees.findOne(employeeId);
    return leaveBalance(this.db.manager, employeeId, Number(year) || new Date().getFullYear());
  }

  @Post()
  @RequirePermissions(Permission.EmployeesManage)
  async add(@Body() dto: LeaveDto) {
    await this.employees.findOne(dto.employeeId);
    await this.db.transaction((m) => registerLeave(m, dto.employeeId, dto.from, dto.to));
    return { ok: true };
  }

  @Delete()
  @RequirePermissions(Permission.EmployeesManage)
  async remove(@Body() dto: LeaveDto) {
    await this.db.query(
      `DELETE FROM "leaves" WHERE "employeeId" = $1 AND "date" BETWEEN $2 AND $3`,
      [dto.employeeId, dto.from, dto.to],
    );
    return { ok: true };
  }
}
