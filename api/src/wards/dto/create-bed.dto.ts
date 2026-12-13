import { IsEnum, IsString, IsUUID, MinLength } from 'class-validator';
import { BedType } from '../ward.entity';

export class CreateBedDto {
  @IsUUID()
  wardId: string;

  @IsString()
  @MinLength(1)
  number: string;

  @IsEnum(BedType)
  type: BedType;
}