import { BadRequestException, Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Matches } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { POSTABLE_ACCOUNTS } from './finance.module';

class DayDto { @Matches(/^\d{4}-\d{2}-\d{2}$/) day: string; }

const DAY = `(m."createdAt" AT TIME ZONE 'Africa/Cairo')::date`;
const DRUG = `(i."drugId" IS NOT NULL OR COALESCE(i."itemType", '') = 'drug')`;
const COST = `-m."qty" * COALESCE(m."unitCost", i."avgCost")`;
// الأيام اللي خلصت بس، عشان صرف نفس اليوم ميضيعش بعد الترحيل
const DAYS = `SELECT to_char(${DAY}, 'YYYY-MM-DD') AS "day",
    round(COALESCE(sum(${COST}) FILTER (WHERE ${DRUG}), 0), 2) AS "drugs",
    round(COALESCE(sum(${COST}) FILTER (WHERE NOT ${DRUG}), 0), 2) AS "supplies"
  FROM "stock_movements" m JOIN "inv_items" i ON i."id" = m."itemId"
  WHERE m."refType" IN ('patient_order', 'prescription') AND m."type" IN ('issue', 'return_in')
    AND ${DAY} < (now() AT TIME ZONE 'Africa/Cairo')::date
    AND NOT EXISTS (SELECT 1 FROM "finance_postings" p WHERE p."key" = 'pharmacy:' || to_char(${DAY}, 'YYYY-MM-DD'))
    AND ($1::text IS NULL OR to_char(${DAY}, 'YYYY-MM-DD') = $1)
  GROUP BY 1 ORDER BY 1 LIMIT 366`;

@Controller('finance/post-pharmacy')
@UseGuards(AuthGuard('jwt'))
export class PharmacyPostingController {
  constructor(private db: DataSource) {}

  @Get()
  list() {
    return this.db.query(DAYS, [null]);
  }

  @Post()
  async post(@Body() d: DayDto, @Req() req: { user: { email: string } }) {
    await this.db.transaction(async (m) => {
      // المفتاح بيمنع ترحيل نفس اليوم مرتين
      const claimed = await m.query('INSERT INTO "finance_postings" ("key") VALUES ($1) ON CONFLICT DO NOTHING RETURNING "key"', ['pharmacy:' + d.day]);
      if (!claimed.length) throw new BadRequestException('اليوم ده اترحل قبل كده');
      const [closed] = await m.query('SELECT 1 FROM "finance_closed_periods" WHERE "month" = $1', [d.day.slice(0, 7)]);
      if (closed) throw new BadRequestException('الفترة المالية دي مقفولة');
      const lines = await this.lines(m, d.day);
      const amount = lines.reduce((s, l) => s + Math.round(l.debit * 100), 0) / 100;
      const [entry] = await m.query(
        `INSERT INTO "finance_records" ("type", "date", "title", "amount", "lines", "status", "createdBy", "decidedBy")
         VALUES ('journal', $1, $2, $3, $4, 'approved', $5, $5) RETURNING "id"`,
        [d.day, 'تكلفة المنصرف للمرضى ' + d.day, amount, JSON.stringify(lines), req.user.email]);
      await m.query('UPDATE "finance_postings" SET "journalId" = $2 WHERE "key" = $1', ['pharmacy:' + d.day, entry.id]);
    });
    return { ok: true };
  }

  private async lines(m: EntityManager, day: string) {
    // الدالة بتشوف اليوم قبل ما يتحجز مفتاحه، فبنشيل الحجز من الشرط
    const [r] = await m.query(DAYS.replace(/AND NOT EXISTS .*/, ''), [day]);
    const accounts = (await m.query(POSTABLE_ACCOUNTS)) as { name: string }[];
    const account = (code: string) => {
      const a = accounts.find((x) => x.name.startsWith(code + ' - '));
      if (!a) throw new BadRequestException('الحساب ' + code + ' مش موجود كحساب فرعي في دليل الحسابات');
      return a.name;
    };
    const lines: { account: string; debit: number; credit: number }[] = [];
    for (const [value, cost, stock] of [[r?.drugs, '5101', '1107'], [r?.supplies, '5102', '1108']]) {
      const n = Number(value ?? 0);
      if (!n) continue;
      // لو المرتجع أكبر من المنصرف القيد بيتعكس
      lines.push({ account: account(n > 0 ? cost : stock), debit: Math.abs(n), credit: 0 });
      lines.push({ account: account(n > 0 ? stock : cost), debit: 0, credit: Math.abs(n) });
    }
    if (!lines.length) throw new BadRequestException('مفيش تكلفة تترحل في اليوم ده');
    return lines;
  }
}
