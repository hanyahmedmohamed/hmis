import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DataSource } from 'typeorm';

const cairo = (col: string) => `to_char(${col}::timestamptz AT TIME ZONE 'Africa/Cairo', 'YYYY-MM')`;

@Controller('finance/budget-collection')
@UseGuards(AuthGuard('jwt'))
export class BudgetCollectionController {
  constructor(private db: DataSource) {}

  @Get()
  report(@Query('year') year: string) {
    if (!/^\d{4}$/.test(year ?? '')) throw new BadRequestException('سنة غير صحيحة');
    return this.db.query(
      `WITH c AS (
        SELECT ${cairo('"paidAt"')} AS "month", "amount" AS "patients", 0 AS "insurers", 0 AS "other" FROM "payments" WHERE "method" <> 'deposit'
        UNION ALL SELECT ${cairo('"createdAt"')}, CASE WHEN "kind" = 'refund' THEN -"amount" ELSE "amount" END, 0, 0 FROM "receipts"
        UNION ALL SELECT to_char("insurerCollectedAt", 'YYYY-MM'), 0, "insurerShare", 0 FROM "invoices" WHERE "insurerCollectedAt" IS NOT NULL AND "status" <> 'void'
        UNION ALL SELECT to_char("date", 'YYYY-MM'), 0, 0, "amount" FROM "finance_records" WHERE "type" = 'receipts' AND "status" = 'approved'
      ), b AS (
        SELECT to_char("date", 'YYYY-MM') AS "month", sum("amount") AS "budget" FROM "finance_records" WHERE "type" = 'budget' AND "status" <> 'rejected' GROUP BY 1
      ), t AS (
        SELECT "month", sum("patients") AS "patients", sum("insurers") AS "insurers", sum("other") AS "other" FROM c GROUP BY 1
      )
      SELECT "month", COALESCE(b."budget", 0) AS "budget", COALESCE(t."patients", 0) AS "patients",
        COALESCE(t."insurers", 0) AS "insurers", COALESCE(t."other", 0) AS "other"
      FROM b FULL JOIN t USING ("month") WHERE left("month", 4) = $1 ORDER BY "month"`,
      [year]);
  }
}
