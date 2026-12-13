import {
  IsDateString,
  IsEnum,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';
import { Anesthesia } from '../surgery.entity';

export class CreateSurgeryDto {
  @IsUUID()
  patientId: string;

  @IsUUID()
  surgeonId: string;

  @IsUUID()
  theatreId: string;

  @IsString()
  @MinLength(3)
  procedure: string;

  @IsDateString()
  startsAt: string;

  @IsDateString()
  endsAt: string;

  @IsEnum(Anesthesia)
  anesthesia: Anesthesia;
}