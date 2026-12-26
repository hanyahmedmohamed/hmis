import { IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { Anesthesia } from '../../surgery/surgery.entity';
import { AdmitDto } from './admit.dto';

export class SurgeryAdmissionDto extends AdmitDto {
  @IsDateString() checkIn: string;
  @IsDateString() checkOut: string;
  @IsUUID() doctorId: string;
  @IsUUID() declare operationId: string;
  @IsUUID() theatreId: string;
  @IsDateString() surgeryAt: string;
  @IsInt() @Min(15) @Max(1440) durationMinutes: number;
  @IsEnum(Anesthesia) anesthesia: Anesthesia;
  @IsOptional() @IsUUID() insurerId?: string;
  @IsOptional() @IsString() @MaxLength(100) cardNo?: string;
  @IsOptional() @IsDateString() cardExpiry?: string;
  @IsOptional() @IsString() @MaxLength(200) referredBy?: string;
  @IsOptional() @IsString() @MaxLength(200) employer?: string;
  @IsOptional() @IsString() @MaxLength(200) accompanying?: string;
  @IsOptional() @IsString() @MaxLength(1000) comment?: string;
}
