import { BadRequestException, Body, Controller, Get, Module, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsIn, IsNumber, IsOptional, IsString, Matches, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export class ExpenseDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date: string;
  @IsIn(['مرتبات', 'إيجار', 'كهرباء ومياه', 'صيانة', 'مشتريات نقدية', 'أخرى']) category: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) amount: number;
  @IsOptional() @IsString() note?: string;
}

@Controller('accounts')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class AccountsController {
  constructor(private db: DataSource) {}

  @Get()
  @RequirePermissions(Permission.AccountsManage)
  async month(@Query('month') month: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '')) throw new BadRequestException('شهر غير صحيح');
    const [totals] = await this.db.query(
      `SELECT
        (SELECT COALESCE(SUM("amount"), 0) FROM "payments" WHERE "method" <> 'deposit' AND to_char("paidAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Africa/Cairo', 'YYYY-MM') = $1)
        + (SELECT COALESCE(SUM(CASE WHEN "kind" = 'refund' THEN -"amount" ELSE "amount" END), 0) FROM "receipts" WHERE to_char("createdAt" AT TIME ZONE 'Africa/Cairo', 'YYYY-MM') = $1) AS "patients",
        (SELECT COALESCE(SUM("insurerShare"), 0) FROM "invoices" WHERE to_char("insurerCollectedAt", 'YYYY-MM') = $1 AND "status" <> 'void') AS "insurers",
        (SELECT COALESCE(SUM("amount"), 0) FROM "inv_payments" WHERE to_char("createdAt" AT TIME ZONE 'Africa/Cairo', 'YYYY-MM') = $1) AS "suppliers",
        (SELECT COALESCE(SUM("amount"), 0) FROM "expenses" WHERE to_char("date", 'YYYY-MM') = $1) AS "expenses"`,
      [month]);
    const list = await this.db.query(
      `SELECT "id", to_char("date", 'YYYY-MM-DD') AS "date", "category", "amount", "note" FROM "expenses" WHERE to_char("date", 'YYYY-MM') = $1 ORDER BY "date" DESC`,
      [month]);
    return { totals, list };
  }

  @Post('expenses')
  @RequirePermissions(Permission.AccountsManage)
  async add(@Body() d: ExpenseDto, @Req() req: { user: { email: string } }) {
    await this.db.query('INSERT INTO "expenses" ("date", "category", "amount", "note", "byUser") VALUES ($1, $2, $3, $4, $5)',
      [d.date, d.category, d.amount, d.note ?? null, req.user.email]);
    return { ok: true };
  }
}

@Module({ controllers: [AccountsController] })
export class AccountsModule {}
