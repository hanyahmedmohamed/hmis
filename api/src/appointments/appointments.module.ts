import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DoctorsModule } from '../doctors/doctors.module';
import { PatientsModule } from '../patients/patients.module';
import { Appointment } from './appointment.entity';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsService } from './appointments.service';
import { BookingController } from './booking.controller';
import { ClinicServicesController } from './clinic-services.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Appointment]), DoctorsModule, PatientsModule],
  controllers: [AppointmentsController, BookingController, ClinicServicesController],
  providers: [AppointmentsService],
})
export class AppointmentsModule {}