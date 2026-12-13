import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MinLength,
} from 'class-validator';

export class CreatePatientDto {
  @IsString()
  @MinLength(3)
  fullName: string;

  // الرقم القومي المصري 14 رقم (اختياري)
  @IsOptional()
  @Matches(/^\d{14}$/, { message: 'الرقم القومي لازم يكون 14 رقم' })
  nationalId?: string;

  @IsDateString()
  dob: string;

  @IsIn(['M', 'F'])
  gender: string;

  @IsOptional()
  @IsString()
  @Length(7, 20)
  phone?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsIn(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'])
  bloodType?: string;

}