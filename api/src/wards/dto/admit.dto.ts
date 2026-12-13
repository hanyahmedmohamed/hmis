import { IsOptional, IsString, IsUUID } from 'class-validator';

export class AdmitDto {
  @IsUUID()
  patientId: string;

  @IsUUID()
  bedId: string;

  @IsOptional()
  @IsString()
  reason?: string;
}