import { BadRequestException, Body, Controller, Delete, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsDateString, IsUUID, Matches } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { EmployeesService } from '../employees/employees.service';
import { Permission } from '../users/permission.enum';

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

  @Post()
  @RequirePermissions(Permission.EmployeesManage)
  async add(@Body() dto: LeaveDto) {
    const days = (Date.parse(dto.to) - Date.parse(dto.from)) / 86_400_000;
    if (days < 0 || days > 60) throw new BadRequestException('الفترة غير صحيحة');
    await this.employees.findOne(dto.employeeId);
    await this.db.query(
      `INSERT INTO "leaves" SELECT $1, d::date FROM generate_series($2::date, $3::date, '1 day') d ON CONFLICT DO NOTHING`,
      [dto.employeeId, dto.from, dto.to],
    );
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
