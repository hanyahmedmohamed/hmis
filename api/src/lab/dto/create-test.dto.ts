import { IsNumber, IsOptional, IsString, MinLength } from 'class-validator';

export class CreateTestDto {
  @IsString()
  @MinLength(2)
  name: string;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsOptional()
  @IsNumber()
  refMin?: number;

  @IsOptional()
  @IsNumber()
  refMax?: number;
}