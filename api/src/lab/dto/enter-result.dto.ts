import { IsNumber } from 'class-validator';

export class EnterResultDto {
  @IsNumber()
  value: number;
}