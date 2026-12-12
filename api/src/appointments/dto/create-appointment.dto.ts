import { IsDateString, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateAppointmentDto {
  @IsUUID()
  patientId: string;

  @IsUUID()
  doctorId: string;

  // مثال: 2026-12-19T10:00:00.000Z
  @IsDateString()
  startsAt: string;

  @IsOptional()
  @IsString()
  notes?: string;
}