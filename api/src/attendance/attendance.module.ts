import { LeavesController } from './leaves.controller';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Employee } from '../employees/employee.entity';
import { EmployeesModule } from '../employees/employees.module';
import { AttendanceController } from './attendance.controller';
import { Attendance } from './attendance.entity';
import { AttendanceService } from './attendance.service';
import { PayrollController } from './payroll.controller';
import { ReportController } from './report.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Attendance, Employee]), EmployeesModule],
  controllers: [AttendanceController, ReportController, PayrollController, LeavesController],
  providers: [AttendanceService, ReportController],
})
export class AttendanceModule {}

