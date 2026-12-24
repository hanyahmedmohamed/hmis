import { IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateRadOrderDto {
  @IsUUID()
  patientId: string;

  @IsUUID()
  doctorId: string;

  @IsUUID()
  serviceId: string;

  @IsOptional()
  @IsString()
  clinicalNotes?: string;
}