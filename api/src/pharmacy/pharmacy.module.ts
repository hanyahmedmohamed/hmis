import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DoctorsModule } from '../doctors/doctors.module';
import { InventoryModule } from '../inventory/inventory.module';
import { PatientsModule } from '../patients/patients.module';
import { PharmacyController } from './pharmacy.controller';
import {
  Drug,
  DrugBatch,
  Prescription,
  PrescriptionItem,
} from './pharmacy.entity';
import { PharmacyService } from './pharmacy.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Drug, DrugBatch, Prescription, PrescriptionItem]),
    PatientsModule,
    DoctorsModule,
    InventoryModule,
  ],
  controllers: [PharmacyController],
  providers: [PharmacyService],
})
export class PharmacyModule {}