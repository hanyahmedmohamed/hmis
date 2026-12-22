import { IsBoolean, IsDateString, IsEmail, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, MinLength } from 'class-validator';

export class CreatePatientDto {
  @IsString() @MinLength(1) @MaxLength(50) nameAr1: string;
  @IsString() @MinLength(1) @MaxLength(50) nameAr2: string;
  @IsString() @MinLength(1) @MaxLength(50) nameAr3: string;
  @IsString() @MinLength(1) @MaxLength(50) nameAr4: string;
  @IsString() @MinLength(1) @MaxLength(50) nameEn1: string;
  @IsString() @MinLength(1) @MaxLength(50) nameEn2: string;
  @IsString() @MinLength(1) @MaxLength(50) nameEn3: string;
  @IsString() @MinLength(1) @MaxLength(50) nameEn4: string;

  @IsIn(['M', 'F']) gender: string;
  @IsDateString() dob: string;
  @IsString() @Length(3, 30) nationalId: string;
  @IsString() @MinLength(2) @MaxLength(60) nationality: string;
  @IsString() @Length(7, 20) phone: string;
  @IsString() @MinLength(2) @MaxLength(100) referralSource: string;

  @IsOptional() @IsIn(['national_id', 'passport', 'birth_certificate', 'other']) idType?: string;
  @IsOptional() @IsUUID() companyId?: string;
  @IsOptional() @IsBoolean() isVip?: boolean;
  @IsOptional() @IsBoolean() notifyEmail?: boolean;
  @IsOptional() @IsBoolean() notifySms?: boolean;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(200) birthPlace?: string;
  @IsOptional() @IsString() @MaxLength(200) maritalStatus?: string;
  @IsOptional() @IsString() @MaxLength(200) job?: string;
  @IsOptional() @IsString() @MaxLength(200) homePhone?: string;
  @IsOptional() @IsString() @MaxLength(200) ssn?: string;
  @IsOptional() @IsString() @MaxLength(200) address?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
  @IsOptional() @IsIn(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']) bloodType?: string;
  // صورة مصغّرة من الفرونت
  @IsOptional() @Matches(/^data:image\/jpeg;base64,/) @MaxLength(90000) photo?: string;
}
