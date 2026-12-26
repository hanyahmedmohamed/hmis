import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PatientsModule } from '../patients/patients.module';
import { AccommodationType, Admission, Bed, Floor, Room } from './ward.entity';
import { WardsController } from './wards.controller';
import { DischargeController } from './discharge.controller';
import { WardsService } from './wards.service';
import { SetupController } from './setup.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([Floor, Room, AccommodationType, Bed, Admission]),
    PatientsModule,
  ],
  controllers: [WardsController, SetupController, DischargeController],
  providers: [WardsService],
})
export class WardsModule {}