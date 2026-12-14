import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { Permission } from '../users/permission.enum';
import { CreateEmployeeDto } from './dto/create-employee.dto';
import { SetScheduleDto } from './dto/set-schedule.dto';
import { EmployeesService } from './employees.service';

@Controller('employees')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class EmployeesController {
  constructor(private service: EmployeesService) {}

  @Post()
  @RequirePermissions(Permission.EmployeesManage)
  create(@Body() dto: CreateEmployeeDto) {
    return this.service.create(dto);
  }

  @Get()
  @RequirePermissions(
    Permission.EmployeesManage,
    Permission.ScheduleManage,
    Permission.AttendanceView,
    Permission.AttendanceRecord,
  )
  findAll() {
    return this.service.findAll();
  }

  @Patch(':id/active')
  @RequirePermissions(Permission.EmployeesManage)
  setActive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { isActive: boolean },
  ) {
    return this.service.setActive(id, body.isActive === true);
  }

  @Patch(':id/schedule')
  @RequirePermissions(Permission.ScheduleManage)
  setSchedule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetScheduleDto,
  ) {
    return this.service.setSchedule(id, dto);
  }

   @Patch(':id/overtime')
  @RequirePermissions(Permission.EmployeesManage)
  setOvertime(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { enabled: boolean },
  ) {
    return this.service.setOvertime(id, body.enabled === true);
  }
}