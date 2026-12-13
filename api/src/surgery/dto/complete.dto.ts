import { IsOptional, IsString } from 'class-validator';

export class CompleteDto {
  @IsOptional()
  @IsString()
  notes?: string;
}