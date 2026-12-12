import { IsIn, IsNumber, IsOptional, Min } from 'class-validator';

export class AddPaymentDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount: number;

  @IsOptional()
  @IsIn(['cash', 'card', 'transfer'])
  method?: string;
}