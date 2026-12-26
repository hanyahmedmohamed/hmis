import { BadRequestException, Controller, Get, Module, NotFoundException, Param, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';
import { REPORTS, Where } from './definitions';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LIMIT = 5000;

export class FinQ {
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
  @IsOptional() @IsString() @MaxLength(100) account?: string;
}

@Controller('financial-reports')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
@RequirePermissions(Permission.AccountsManage)
export class FinancialReportsController {
  constructor(private db: DataSource) {}

  @Get()
  list() {
    return Object.entries(REPORTS).map(([key, r]) => ({ key, group: r.group, title: r.title, filters: r.filters }));
  }

  @Get(':key')
  async run(@Param('key') key: string, @Query() q: FinQ) {
    const report = Object.hasOwn(REPORTS, key) ? REPORTS[key] : undefined;
    if (!report) throw new NotFoundException('التقرير غير موجود');
    if (q.from && q.to && q.from > q.to) throw new BadRequestException('تاريخ البداية بعد تاريخ النهاية');
    const where = new Where(q);
    const rows: Record<string, unknown>[] = await this.db.query(
      `SELECT * FROM (${report.sql(where)}) report LIMIT ${LIMIT + 1}`,
      where.params,
    );
    return { rows: rows.slice(0, LIMIT), truncated: rows.length > LIMIT };
  }
}

@Module({ controllers: [FinancialReportsController] })
export class FinancialReportsModule {}
