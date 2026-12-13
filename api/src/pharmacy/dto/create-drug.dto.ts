import { IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';

export class CreateDrugDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  reorderLevel?: number;
}