import { IsUUID } from 'class-validator';

export class TransferDto {
  @IsUUID()
  bedId: string;
}