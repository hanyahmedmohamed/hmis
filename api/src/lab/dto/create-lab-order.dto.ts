import { ArrayMinSize, ArrayUnique, IsArray, IsUUID } from 'class-validator';

export class CreateLabOrderDto {
  @IsUUID()
  patientId: string;

  @IsUUID()
  doctorId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  testIds: string[];
}