import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AuditService } from './audit.service';

interface Req {
  method: string;
  originalUrl: string;
  ip?: string;
  params: Record<string, string>;
  user?: { id: string; email: string; role: string };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// بنسجّل: كل التعديلات + قراءة ملف مريض واحد
// ومش بنسجّل: قوائم عامة، ولا طلبات الـ audit نفسها
function shouldLog(method: string, path: string) {
  if (path.startsWith('/audit')) return false;
  if (path.startsWith('/auth/me')) return false;
  if (method !== 'GET') return true;
  // تقارير المرضى فيها بيانات حساسة، بنسجّل كل مين شغّل إيه
  if (path.startsWith('/patient-reports/') || path.startsWith('/financial-reports/')) return true;
  return /^\/patients\/[^/]+$/.test(path);
}

function actionOf(method: string, path: string) {
  if (method === 'GET') return 'READ';
  if (method === 'POST' && path.endsWith('/payments')) return 'PAYMENT';
  if (method === 'POST' && path.endsWith('/login')) return 'LOGIN';
  if (method === 'POST') return 'CREATE';
  if (method === 'PATCH' && path.endsWith('/cancel')) return 'CANCEL';
  if (method === 'PATCH' || method === 'PUT') return 'UPDATE';
  if (method === 'DELETE') return 'DELETE';
  return method;
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private audit: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const http = context.switchToHttp();
    const req = http.getRequest<Req>();
    const res = http.getResponse<{ statusCode: number }>();
    const path = req.originalUrl.split('?')[0];

    if (!shouldLog(req.method, path)) return next.handle();

    const segments = path.split('/').filter(Boolean);
    const entity = segments[0] ?? 'unknown';
    const entityId = segments.find((s) => UUID.test(s)) ?? null;

    const write = (statusCode: number) =>
      void this.audit.record({
        userId: req.user?.id ?? null,
        userEmail: req.user?.email ?? null,
        role: req.user?.role ?? null,
        action: actionOf(req.method, path),
        entity,
        entityId,
        method: req.method,
        path,
        statusCode,
        ip: req.ip ?? null,
      });

    return next.handle().pipe(
      tap({
        next: () => write(res.statusCode),
        error: (err: { status?: number }) => write(err?.status ?? 500),
      }),
    );
  }
}