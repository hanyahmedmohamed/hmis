import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DoctorsModule } from '../doctors/doctors.module';
import { PatientsModule } from '../patients/patients.module';
import { LabController } from './lab.controller';
import { LabOrder, LabOrderItem, LabTest } from './lab.entity';
import { LabService } from './lab.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([LabTest, LabOrder, LabOrderItem]),
    PatientsModule,
    DoctorsModule,
  ],
  controllers: [LabController],
  providers: [LabService],
})
export class LabModule {}