import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PatientsModule } from '../patients/patients.module';
import { Admission, Bed, BedRate, Ward } from './ward.entity';
import { WardsController } from './wards.controller';
import { WardsService } from './wards.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Ward, Bed, BedRate, Admission]),
    PatientsModule,
  ],
  controllers: [WardsController],
  providers: [WardsService],
})
export class WardsModule {}