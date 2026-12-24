import { ArrayUnique, IsArray, IsIn } from 'class-validator';
import { Permission } from '../permission.enum';
import { SCREEN_PERMISSIONS } from '../../auth/screens';

export class SetPermissionsDto {
  @IsArray()
  @ArrayUnique()
  @IsIn([...Object.values(Permission), ...SCREEN_PERMISSIONS], { each: true })
  permissions: string[];
}