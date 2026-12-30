import { BadRequestException, Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsString, IsUUID } from 'class-validator';
import { DataSource } from 'typeorm';
import { POSTABLE_ACCOUNTS } from './finance.module';

class PostDto {
  @IsUUID() id: string;
  @IsString() cashAccount: string;
  @IsString() account: string;
}

@Controller('finance/post-treasury')
@UseGuards(AuthGuard('jwt'))
export class TreasuryPostingController {
  constructor(private db: DataSource) {}

  @Get()
  async list() {
    const [rows, accounts] = await Promise.all([
      this.db.query(`SELECT "id", "type", "date"::text AS "date", "title", "party", "ref", "amount" FROM "finance_records"
        WHERE "type" IN ('payments', 'receipts') AND "status" = 'approved' AND "postedId" IS NULL AND "amount" > 0
        ORDER BY "date", "createdAt" LIMIT 300`),
      this.db.query(POSTABLE_ACCOUNTS),
    ]);
    return { rows, accounts };
  }

  @Post()
  async post(@Body() d: PostDto, @Req() req: { user: { email: string } }) {
    if (d.cashAccount === d.account) throw new BadRequestException('لازم الحسابين يكونوا مختلفين');
    await this.db.transaction(async (m) => {
      // القفل بيمنع ترحيل نفس الحركة مرتين
      const [r] = await m.query(
        `SELECT "type", "date"::text AS "date", "title", "party", "ref", "amount" FROM "finance_records"
         WHERE "id" = $1 AND "type" IN ('payments', 'receipts') AND "status" = 'approved' AND "postedId" IS NULL AND "amount" > 0 FOR UPDATE`, [d.id]);
      if (!r) throw new BadRequestException('الحركة مش معتمدة أو اترحلت قبل كده');
      const [closed] = await m.query('SELECT 1 FROM "finance_closed_periods" WHERE "month" = $1', [r.date.slice(0, 7)]);
      if (closed) throw new BadRequestException('الفترة المالية دي مقفولة');
      const known = new Set(((await m.query(POSTABLE_ACCOUNTS)) as { name: string }[]).map((a) => a.name));
      if (!known.has(d.cashAccount) || !known.has(d.account)) throw new BadRequestException('اختار حساب فرعي من دليل الحسابات');
      const amount = Number(r.amount);
      const receipt = r.type === 'receipts';
      // المقبوضات: الخزينة مدينة. المدفوعات: الخزينة دائنة
      const lines = [
        { account: receipt ? d.cashAccount : d.account, debit: amount, credit: 0 },
        { account: receipt ? d.account : d.cashAccount, debit: 0, credit: amount },
      ];
      const [entry] = await m.query(
        `INSERT INTO "finance_records" ("type", "date", "title", "party", "ref", "amount", "lines", "status", "createdBy", "decidedBy")
         VALUES ('journal', $1, $2, $3, $4, $5, $6, 'approved', $7, $7) RETURNING "id"`,
        [r.date, r.title, r.party, r.ref, amount, JSON.stringify(lines), req.user.email]);
      await m.query('UPDATE "finance_records" SET "postedId" = $2 WHERE "id" = $1', [d.id, entry.id]);
    });
    return { ok: true };
  }
}
