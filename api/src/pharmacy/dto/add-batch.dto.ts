import { IsDateString, IsInt, IsString, IsUUID, Min, MinLength } from 'class-validator';

export class AddBatchDto {
  @IsUUID()
  drugId: string;

  @IsString()
  @MinLength(1)
  batchNumber: string;

  @IsInt()
  @Min(1)
  quantity: number;

  // مثال: 2027-06-30
  @IsDateString()
  expiryDate: string;
}