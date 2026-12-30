import { MyController } from './my.controller';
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
import { ImportController } from './import.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Attendance, Employee]), EmployeesModule],
  controllers: [MyController, AttendanceController, ReportController, PayrollController, LeavesController, ImportController],
  providers: [AttendanceService, ReportController],
})
export class AttendanceModule {}

