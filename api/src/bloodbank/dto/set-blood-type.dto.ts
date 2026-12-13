import { IsIn } from 'class-validator';

export class SetBloodTypeDto {
  @IsIn(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'])
  bloodType: string;
}
