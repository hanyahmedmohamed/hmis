import { IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

export class CreateEmployeeDto {
  @IsString()
  @MinLength(2)
  code: string;

  @IsString()
  @MinLength(3)
  fullName: string;

  @IsString()
  @MinLength(2)
  department: string;

  @IsString()
  @MinLength(2)
  jobTitle: string;

  @IsOptional()
  @IsUUID()
  userId?: string;
}