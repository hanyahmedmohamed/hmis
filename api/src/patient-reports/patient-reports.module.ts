import { Module } from '@nestjs/common';
import { PatientReportsController } from './patient-reports.controller';

@Module({ controllers: [PatientReportsController] })
export class PatientReportsModule {}
