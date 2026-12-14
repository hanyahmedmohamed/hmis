import { IsBoolean } from 'class-validator';

export class OvertimeDecisionDto {
  @IsBoolean()
  approve: boolean;
}