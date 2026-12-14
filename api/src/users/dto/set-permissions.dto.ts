import { ArrayUnique, IsArray, IsEnum } from 'class-validator';
import { Permission } from '../permission.enum';

export class SetPermissionsDto {
  @IsArray()
  @ArrayUnique()
  @IsEnum(Permission, { each: true })
  permissions: Permission[];
}