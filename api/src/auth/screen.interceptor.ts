import { CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from '@nestjs/common';
import { screensFor } from './screens';

// شرط إضافي فوق الـ guards الموجودة: لازم المستخدم يكون معاه صلاحية الشاشة
@Injectable()
export class ScreenInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest<{
      method: string;
      path: string;
      user?: { role: string; permissions?: string[] };
    }>();
    const { user } = req;
    if (user && user.role !== 'admin') {
      const screens = screensFor(req.method, req.path);
      if (screens && !screens.some((s) => user.permissions?.includes(s))) {
        throw new ForbiddenException('ليس لديك صلاحية على هذه الشاشة');
      }
    }
    return next.handle();
  }
}
