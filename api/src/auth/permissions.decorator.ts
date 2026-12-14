import { SetMetadata } from '@nestjs/common';
import { Permission } from '../users/permission.enum';

export const PERMISSIONS_KEY = 'permissions';
export const RequirePermissions = (...p: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, p);