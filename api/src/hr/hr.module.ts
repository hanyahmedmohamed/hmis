import { EmployeeFileController } from './employee-file.controller';
import { BadRequestException, Body, Controller, Get, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsBoolean, IsDateString, IsNumber, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

class HrDto {
  @Matches(/^[a-z-]+$/) type: string;
  @IsOptional() @IsUUID() employeeId?: string;
  @IsString() @MaxLength(500) title: string;
  @IsOptional() @IsDateString() fromDate?: string;
  @IsOptional() @IsDateString() toDate?: string;
  @IsOptional() @IsNumber() amount?: number;
}
class DecideDto {
  @IsBoolean() approve: boolean;
}

@Controller('hr')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
class HrController {
  constructor(private db: DataSource) {}

  @Get()
  @RequirePermissions(Permission.EmployeesManage)
  list(@Query('type') type?: string) {
    return this.db.query(
      `SELECT r.id, r.type, r.title, r.amount, r.status,
              r."fromDate"::text AS "fromDate", r."toDate"::text AS "toDate", e."fullName" AS employee
       FROM hr_records r LEFT JOIN employees e ON e.id = r."employeeId"
       WHERE ($1::text IS NULL AND r.status = 'pending') OR r.type = $1
       ORDER BY r."createdAt" DESC LIMIT 300`,
      [type ?? null],
    );
  }

  @Post()
  @RequirePermissions(Permission.EmployeesManage)
  async add(@Body() d: HrDto, @Req() req: any) {
    if (d.fromDate && d.toDate && d.toDate < d.fromDate) throw new BadRequestException('تاريخ النهاية قبل البداية');
    await this.db.query(
      `INSERT INTO hr_records ("type","employeeId","title","fromDate","toDate","amount","createdBy")
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [d.type, d.employeeId ?? null, d.title, d.fromDate ?? null, d.toDate ?? null, d.amount ?? null, req.user?.username ?? ''],
    );
    return { ok: true };
  }

  @Patch(':id')
  @RequirePermissions(Permission.EmployeesManage)
  async decide(@Param('id', ParseUUIDPipe) id: string, @Body() d: DecideDto, @Req() req: any) {
    await this.db.query(
      `UPDATE hr_records SET status = $1, "decidedBy" = $2 WHERE id = $3 AND status = 'pending'`,
      [d.approve ? 'approved' : 'rejected', req.user?.username ?? '', id],
    );
    return { ok: true };
  }
}

@Module({ controllers: [HrController, EmployeeFileController] })
export class HrModule {}
