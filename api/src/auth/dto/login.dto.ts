import { IsString, MinLength } from 'class-validator';

export class LoginDto {
  // اسم المستخدم أو البريد الإلكتروني
  @IsString()
  @MinLength(3)
  username: string;

  @IsString()
  @MinLength(6)
  password: string;
}