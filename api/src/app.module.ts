import { FinanceModule } from './finance/finance.module';
import { HrModule } from './hr/hr.module';
import { AccountsModule } from './accounts/accounts.module';
import { VisitsModule } from './visits/visits.module';
import { InventoryModule } from './inventory/inventory.module';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ScreenInterceptor } from './auth/screen.interceptor';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { PatientsModule } from './patients/patients.module';
import { DoctorsModule } from './doctors/doctors.module';
import { AppointmentsModule } from './appointments/appointments.module';
import { BillingModule } from './billing/billing.module';
import { AuditModule } from './audit/audit.module';
import { WardsModule } from './wards/wards.module';
import { PharmacyModule } from './pharmacy/pharmacy.module';
import { LabModule } from './lab/lab.module';
import { RadiologyModule } from './radiology/radiology.module';
import { BloodbankModule } from './bloodbank/bloodbank.module';
import { SurgeryModule } from './surgery/surgery.module';
import { FinancialReportsModule } from './financial-reports/financial-reports.module';
import { ReportsModule } from './reports/reports.module';
import { PatientReportsModule } from './patient-reports/patient-reports.module';
import { EmployeesModule } from './employees/employees.module';
import { AttendanceModule } from './attendance/attendance.module';


@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),

    ThrottlerModule.forRoot([{ ttl: 60000, limit: 100 }]),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST'),
        port: Number(config.get<string>('DB_PORT')),
        username: config.get<string>('DB_USER'),
        password: config.get<string>('DB_PASSWORD'),
        database: config.get<string>('DB_NAME'),
        autoLoadEntities: true,

        synchronize: false,
        migrations: [__dirname + '/migrations/*{.ts,.js}'],
        migrationsRun: true,
        
      }),
    }),

    UsersModule,
    AuthModule,
    PatientsModule,
    DoctorsModule,
    AppointmentsModule,
    BillingModule,
    AuditModule,
    WardsModule,
    PharmacyModule,
    LabModule,
    RadiologyModule,
    BloodbankModule,
    SurgeryModule,
    ReportsModule,
    PatientReportsModule,
    FinancialReportsModule,
    EmployeesModule,
    FinanceModule, AttendanceModule, HrModule, InventoryModule, VisitsModule, AccountsModule,
  ],
  controllers: [AppController],
  providers: [AppService, { provide: APP_INTERCEPTOR, useClass: ScreenInterceptor }],
})
export class AppModule {}


