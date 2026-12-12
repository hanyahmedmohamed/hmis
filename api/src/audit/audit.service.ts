import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './audit-log.entity';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@InjectRepository(AuditLog) private repo: Repository<AuditLog>) {}

  // لو التسجيل فشل، مانوقّفش الطلب الأصلي
  async record(entry: Partial<AuditLog>) {
    try {
      await this.repo.save(this.repo.create(entry));
    } catch (err) {
      this.logger.error('فشل تسجيل الـ audit', err as Error);
    }
  }

  findAll(filters: { entity?: string; userEmail?: string }) {
    const qb = this.repo
      .createQueryBuilder('a')
      .orderBy('a.createdAt', 'DESC')
      .take(200);
    if (filters.entity) qb.andWhere('a.entity = :e', { e: filters.entity });
    if (filters.userEmail) {
      qb.andWhere('a.userEmail ILIKE :u', { u: `%${filters.userEmail}%` });
    }
    return qb.getMany();
  }
}