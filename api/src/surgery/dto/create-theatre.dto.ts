import { IsString, MinLength } from 'class-validator';

export class CreateTheatreDto {
  @IsString()
  @MinLength(2)
  name: string;
}