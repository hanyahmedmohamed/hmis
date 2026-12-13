import { IsString, MinLength } from 'class-validator';

export class CreateWardDto {
  @IsString()
  @MinLength(2)
  name: string;
}