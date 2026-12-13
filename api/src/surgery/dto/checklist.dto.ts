import { IsBoolean } from 'class-validator';

export class ChecklistDto {
  @IsBoolean()
  checkIdentity: boolean;

  @IsBoolean()
  checkConsent: boolean;

  @IsBoolean()
  checkFasting: boolean;

  @IsBoolean()
  checkSiteMarked: boolean;
}