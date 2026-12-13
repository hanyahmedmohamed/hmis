import { IsDateString, IsIn, IsString, MinLength } from 'class-validator';

export class AddUnitDto {
  @IsString()
  @MinLength(3)
  bagNumber: string;

  @IsIn(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'])
  bloodType: string;

  @IsDateString()
  expiryDate: string;
}
