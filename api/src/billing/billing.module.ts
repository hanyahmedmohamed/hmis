import { CopayController } from './copay.controller';
import { ClaimsController } from './claims.controller';
import { InsuranceController } from './insurance.controller';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Appointment } from '../appointments/appointment.entity';
import { PatientsModule } from '../patients/patients.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { Invoice, InvoiceItem, Payment } from './invoice.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Invoice, InvoiceItem, Payment, Appointment]),
    PatientsModule,
  ],
  controllers: [BillingController, InsuranceController, ClaimsController, CopayController],
  providers: [BillingService],
})
export class BillingModule {}

