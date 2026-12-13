import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DoctorsModule } from '../doctors/doctors.module';
import { PatientsModule } from '../patients/patients.module';
import { Surgery, Theatre } from './surgery.entity';
import { SurgeryController } from './surgery.controller';
import { SurgeryService } from './surgery.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Surgery, Theatre]),
    PatientsModule,
    DoctorsModule,
  ],
  controllers: [SurgeryController],
  providers: [SurgeryService],
})
export class SurgeryModule {}