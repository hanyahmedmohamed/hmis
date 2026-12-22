import { IsString, IsUUID, MinLength } from 'class-validator';

export class CreateBedDto {
  @IsUUID()
  roomId: string;

  @IsString()
  @MinLength(1)
  number: string;
}
