import { IsInt, IsUUID, Max, Min } from 'class-validator';

export class CreateBloodRequestDto {
  @IsUUID()
  patientId: string;

  @IsUUID()
  doctorId: string;

  @IsInt()
  @Min(1)
  @Max(10)
  units: number;
}
