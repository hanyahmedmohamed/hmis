import { IsEnum, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';
import { Modality } from '../radiology.entity';

export class CreateRadOrderDto {
  @IsUUID()
  patientId: string;

  @IsUUID()
  doctorId: string;

  @IsUUID()
  serviceId: string;

  @IsEnum(Modality)
  modality: Modality;

  @IsString()
  @MinLength(2)
  bodyPart: string;

  @IsOptional()
  @IsString()
  clinicalNotes?: string;
}