import {
  Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';
import { AttendanceService } from './attendance.service';
import { EditAttendanceDto } from './dto/edit.dto';
import { OvertimeDecisionDto } from './dto/overtime-decision.dto';
import { RecordDto } from './dto/record.dto';

type Req_ = { user: { email: string } };

@Controller('attendance')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class AttendanceController {
  constructor(private service: AttendanceService) {}

  @Post('check-in')
  @RequirePermissions(Permission.AttendanceRecord)
  checkIn(@Body() dto: RecordDto, @Req() req: Req_) {
    return this.service.checkIn(dto.employeeId, req.user.email);
  }

  @Post('check-out')
  @RequirePermissions(Permission.AttendanceRecord)
  checkOut(@Body() dto: RecordDto) {
    return this.service.checkOut(dto.employeeId);
  }

  @Get()
  @RequirePermissions(Permission.AttendanceView, Permission.AttendanceEdit, Permission.OvertimeApprove)
  list(@Query('from') from?: string, @Query('to') to?: string, @Query('employeeId') employeeId?: string) {
    return this.service.list(from, to, employeeId);
  }

  @Patch(':id')
  @RequirePermissions(Permission.AttendanceEdit)
  edit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EditAttendanceDto, @Req() req: Req_) {
    return this.service.edit(id, dto, req.user.email);
  }

  @Patch(':id/overtime')
  @RequirePermissions(Permission.OvertimeApprove)
  overtime(@Param('id', ParseUUIDPipe) id: string, @Body() dto: OvertimeDecisionDto) {
    return this.service.decideOvertime(id, dto.approve);
  }
}