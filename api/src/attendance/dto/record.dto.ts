import { IsUUID } from 'class-validator';

export class RecordDto {
  @IsUUID()
  employeeId: string;
}