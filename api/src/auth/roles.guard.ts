import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '../users/role.enum';
import { ROLES_KEY } from './roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    // لو مفيش @Roles على الرابط، أي مستخدم داخل يقدر يستخدمه
    if (!required || required.length === 0) return true;

    const { user } = context.switchToHttp().getRequest<{ user?: { roles: Role[] } }>();
    return !!user && required.some((r) => user.roles.includes(r));
  }
}