import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DoctorsModule } from '../doctors/doctors.module';
import { Patient } from '../patients/patient.entity';
import { PatientsModule } from '../patients/patients.module';
import { BloodbankController } from './bloodbank.controller';
import { BloodRequest, BloodUnit } from './bloodbank.entity';
import { BloodbankService } from './bloodbank.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([BloodUnit, BloodRequest, Patient]),
    PatientsModule,
    DoctorsModule,
  ],
  controllers: [BloodbankController],
  providers: [BloodbankService],
})
export class BloodbankModule {}
