import { IsString, MinLength } from 'class-validator';

export class ReportDto {
  @IsString()
  @MinLength(3)
  findings: string;

  @IsString()
  @MinLength(3)
  impression: string;
}