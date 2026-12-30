import { ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsEmail, IsEnum, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { SCREEN_PERMISSIONS } from '../../auth/screens';
import { Permission } from '../permission.enum';
import { Role } from '../role.enum';

export class AccountDto {
  @Matches(/^[A-Za-z0-9._-]{3,50}$/, { message: 'اسم المستخدم: حروف إنجليزية وأرقام و . _ - (من 3 إلى 50)' })
  username: string;

  @IsString() @MinLength(2, { message: 'الاسم بالإنجليزية مطلوب' }) @MaxLength(150)
  nameEn: string;

  @IsString() @MinLength(2, { message: 'الاسم بالعربية مطلوب' }) @MaxLength(150)
  nameAr: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'اختار مجموعة واحدة على الأقل' })
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  groupIds: string[];

  // صلاحيات فردية زيادة على صلاحيات المجموعات
  @IsArray()
  @ArrayUnique()
  @IsIn([...Object.values(Permission), ...SCREEN_PERMISSIONS], { each: true })
  permissions: string[];

  @IsBoolean()
  isActive: boolean;

  // مطلوبة عند الإضافة، وفي التعديل بتتكتب بس لو عايز تغيرها
  @ValidateIf((o) => o.password)
  @IsString() @MinLength(6, { message: 'كلمة المرور 6 حروف على الأقل' })
  password?: string;

  @IsOptional() @IsString() @MaxLength(30)
  employeeCode?: string;

  @ValidateIf((o) => o.email)
  @IsEmail({}, { message: 'البريد الإلكتروني غير صحيح' })
  email?: string;

  @IsOptional() @IsString() @MaxLength(30)
  phone?: string;

  @IsOptional() @IsString() @MaxLength(1000)
  notes?: string;
}

export class GroupDto {
  @IsString() @MinLength(2) @MaxLength(100)
  nameAr: string;

  @IsString() @MinLength(2) @MaxLength(100)
  nameEn: string;

  @IsEnum(Role)
  role: Role;

  @IsArray()
  @ArrayUnique()
  @IsIn([...Object.values(Permission), ...SCREEN_PERMISSIONS], { each: true })
  permissions: string[];
}
