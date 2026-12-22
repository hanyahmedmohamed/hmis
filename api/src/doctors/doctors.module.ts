import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersModule } from '../users/users.module';
import { DoctorSchedule } from './doctor-schedule.entity';
import { Doctor } from './doctor.entity';
import { DoctorsController } from './doctors.controller';
import { DoctorsService } from './doctors.service';
import { ClinicsController } from './clinics.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Doctor, DoctorSchedule]), UsersModule],

  controllers: [DoctorsController, ClinicsController],
  providers: [DoctorsService],
  exports: [DoctorsService],
})
export class DoctorsModule {}