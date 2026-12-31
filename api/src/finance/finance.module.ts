import { BadRequestException, Body, Controller, Get, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsArray, IsBoolean, IsDateString, IsNumber, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { FinanceSetupController } from './setup.controller';
import { TreasuryPostingController } from './posting.controller';
import { PharmacyPostingController } from './pharmacy-posting.controller';
import { BudgetCollectionController } from './budget-collection.controller';
import { DoctorFeesController } from './doctor-fees.controller';
import { EtaController } from './eta.controller';

// الحسابات اللي ينفع يترحل عليها: الفرعية بس (اللي مفيش حساب تحتها)
export const POSTABLE_ACCOUNTS = `SELECT a."code" || ' - ' || a."name" AS "name" FROM "finance_setup" a
  WHERE a."kind" = 'accounts'
    AND NOT EXISTS (SELECT 1 FROM "finance_setup" c WHERE c."kind" = 'accounts' AND c."accountId" = a."id")
  ORDER BY a."code"`;

class RecordDto {
  @Matches(/^[a-z-]+$/) type: string;
  @IsDateString() date: string;
  @IsString() @MaxLength(500) title: string;
  @IsOptional() @IsString() @MaxLength(200) party?: string;
  @IsOptional() @IsString() @MaxLength(100) ref?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsNumber() @Min(0) amount?: number;
  @IsOptional() @IsNumber() @Min(0) rate?: number;
  @IsOptional() @IsArray() lines?: { account: string; debit: number; credit: number }[];
}
class DecideDto { @IsBoolean() approve: boolean; }
class PeriodDto { @Matches(/^\d{4}-\d{2}$/) month: string; @IsBoolean() closed: boolean; }
type U = { user: { email: string } };

@Controller('finance')
@UseGuards(AuthGuard('jwt'))
class FinanceController {
  constructor(private db: DataSource) {}

  @Get()
  list(@Query('type') type?: string) {
    return this.db.query(
      `SELECT "id", "type", "date"::text AS "date", "dueDate"::text AS "dueDate", "title", "party", "ref", "amount", "rate", "lines", "status"
       FROM "finance_records" WHERE ($1::text IS NULL AND "status" = 'pending' AND "type" IN ('payments', 'receipts')) OR "type" = $1
       ORDER BY "date" DESC, "createdAt" DESC LIMIT 300`, [type ?? null]);
  }

  @Get('accounts')
  accounts() {
    return this.db.query(POSTABLE_ACCOUNTS);
  }

  @Get('periods')
  periods() {
    return this.db.query('SELECT "month" FROM "finance_closed_periods" ORDER BY "month" DESC');
  }

  private async assertOpen(date: string) {
    const [p] = await this.db.query('SELECT 1 FROM "finance_closed_periods" WHERE "month" = $1', [date.slice(0, 7)]);
    if (p) throw new BadRequestException('الفترة المالية دي مقفولة');
  }

  @Post()
  async add(@Body() d: RecordDto, @Req() req: U) {
    await this.assertOpen(d.date);
    let amount = d.amount ?? null;
    if (d.type === 'journal') {
      const lines = d.lines ?? [];
      const cents = (n: number) => Math.round(Number(n || 0) * 100);
      const debit = lines.reduce((s, l) => s + cents(l.debit), 0);
      const credit = lines.reduce((s, l) => s + cents(l.credit), 0);
      const bad = lines.some((l) => !l.account?.trim() || cents(l.debit) < 0 || cents(l.credit) < 0 || (cents(l.debit) > 0) === (cents(l.credit) > 0));
      if (lines.length < 2 || bad || !debit || debit !== credit) throw new BadRequestException('القيد لازم يكون سطرين على الأقل، ومجموع المدين يساوي الدائن');
      const known = new Set((await this.db.query(POSTABLE_ACCOUNTS) as { name: string }[]).map((a) => a.name));
      const unknown = lines.find((l) => !known.has(l.account));
      if (unknown) throw new BadRequestException(`الحساب "${unknown.account}" مش حساب فرعي في دليل الحسابات`);
      amount = debit / 100;
    }
    await this.db.query(
      `INSERT INTO "finance_records" ("type", "date", "dueDate", "title", "party", "ref", "amount", "rate", "lines", "createdBy")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [d.type, d.date, d.dueDate ?? null, d.title, d.party ?? null, d.ref ?? null, amount, d.rate ?? null, d.lines ? JSON.stringify(d.lines) : null, req.user.email]);
    return { ok: true };
  }

  @Patch('periods')
  async period(@Body() d: PeriodDto, @Req() req: U) {
    if (d.closed) await this.db.query('INSERT INTO "finance_closed_periods" ("month", "closedBy") VALUES ($1, $2) ON CONFLICT DO NOTHING', [d.month, req.user.email]);
    else await this.db.query('DELETE FROM "finance_closed_periods" WHERE "month" = $1', [d.month]);
    return { ok: true };
  }

  @Patch(':id')
  async decide(@Param('id', ParseUUIDPipe) id: string, @Body() d: DecideDto, @Req() req: U) {
    const [r] = await this.db.query('SELECT "date"::text AS "date" FROM "finance_records" WHERE "id" = $1', [id]);
    if (!r) throw new BadRequestException('السجل مش موجود');
    await this.assertOpen(r.date);
    await this.db.query(`UPDATE "finance_records" SET "status" = $2, "decidedBy" = $3 WHERE "id" = $1 AND "status" = 'pending'`,
      [id, d.approve ? 'approved' : 'rejected', req.user.email]);
    return { ok: true };
  }
}

@Module({ controllers: [FinanceController, FinanceSetupController, TreasuryPostingController, PharmacyPostingController, BudgetCollectionController, DoctorFeesController, EtaController] })
export class FinanceModule {}
