import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export class ScheduleDayDto {
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek: number;

  @Matches(HHMM, { message: 'الوقت لازم يكون HH:MM' })
  startTime: string;

  @Matches(HHMM, { message: 'الوقت لازم يكون HH:MM' })
  endTime: string;

  @IsInt()
  @Min(0)
  @Max(120)
  graceMinutes: number;
}

export class SetScheduleDto {
  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => ScheduleDayDto)
  days: ScheduleDayDto[];
}