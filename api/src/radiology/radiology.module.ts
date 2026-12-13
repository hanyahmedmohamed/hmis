import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DoctorsModule } from '../doctors/doctors.module';
import { PatientsModule } from '../patients/patients.module';
import { RadiologyController } from './radiology.controller';
import { RadiologyImage, RadiologyOrder } from './radiology.entity';
import { RadiologyService } from './radiology.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([RadiologyOrder, RadiologyImage]),
    PatientsModule,
    DoctorsModule,
  ],
  controllers: [RadiologyController],
  providers: [RadiologyService],
})
export class RadiologyModule {}