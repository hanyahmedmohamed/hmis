import { IsDateString, IsInt, IsOptional, IsString, IsUUID, Min, MinLength } from 'class-validator';

export class AddBatchDto {
  @IsUUID()
  drugId: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  batchNumber?: string;

  @IsInt()
  @Min(1)
  quantity: number;

  // مثال: 2027-06-30
  @IsDateString()
  expiryDate: string;
}