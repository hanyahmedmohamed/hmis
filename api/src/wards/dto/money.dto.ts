import { IsNumber, Min } from 'class-validator';

export class MoneyDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount: number;
}
