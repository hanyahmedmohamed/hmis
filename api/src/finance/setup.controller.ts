import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';

class ItemDto {
  @IsString() @MinLength(1) @MaxLength(100) code: string;
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(50) type?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) rate?: number;
  @IsOptional() @IsUUID() accountId?: string;
  @IsOptional() @IsUUID() serviceId?: string;
}
const KINDS = ['accounts', 'cost-centers', 'banks', 'eta-codes', 'deductions', 'expense-accounts'];

@Controller('fin-setup')
@UseGuards(AuthGuard('jwt'))
export class FinanceSetupController {
  constructor(private db: DataSource) {}

  @Get(':kind')
  async list(@Param('kind') kind: string) {
    this.check(kind);
    const [rows, accounts, services] = await Promise.all([
      this.db.query(`SELECT f."id", f."code", f."name", f."type", f."rate", a."code" || ' - ' || a."name" AS "account"
        FROM "finance_setup" f LEFT JOIN "finance_setup" a ON a."id" = f."accountId" WHERE f."kind" = $1 ORDER BY f."code"`, [kind]),
      this.db.query(`SELECT "id", "code" || ' - ' || "name" AS "name" FROM "finance_setup" WHERE "kind" = 'accounts' ORDER BY "code"`),
      kind === 'eta-codes' ? this.db.query('SELECT "id", "name" FROM "price_list" ORDER BY "name" LIMIT 5000') : [],
    ]);
    return { rows, accounts, services };
  }

  @Post(':kind')
  async add(@Param('kind') kind: string, @Body() d: ItemDto) {
    this.check(kind);
    let name = d.name?.trim();
    const serviceId = kind === 'eta-codes' ? d.serviceId : null;
    if (kind === 'eta-codes') {
      const [s] = await this.db.query('SELECT "name" FROM "price_list" WHERE "id" = $1', [serviceId ?? null]);
      if (!s) throw new BadRequestException('اختار الخدمة');
      name = s.name;
    }
    if (!name) throw new BadRequestException('اكتب الاسم');
    if (kind === 'accounts' && d.accountId) {
      const [posted] = await this.db.query(
        `SELECT 1 AS "x" FROM "finance_records" r CROSS JOIN LATERAL jsonb_array_elements(r."lines"::jsonb) l
         JOIN "finance_setup" a ON l->>'account' = a."code" || ' - ' || a."name"
         WHERE r."type" = 'journal' AND a."id" = $1 LIMIT 1`, [d.accountId]);
      if (posted) throw new BadRequestException('الحساب الرئيسي عليه قيود، مينفعش تضيف تحته');
    }
    const values = [kind, d.code.trim(), name, d.type ?? null, d.rate ?? null, d.accountId ?? null, serviceId];
    // كود الخدمة بيتحدث لو متسجل قبل كده، والباقي الكود ميتكررش
    const conflict = kind === 'eta-codes' ? 'ON CONFLICT ("serviceId") DO UPDATE SET "code" = EXCLUDED."code", "type" = EXCLUDED."type"' : 'ON CONFLICT DO NOTHING';
    const rows = await this.db.query(
      `INSERT INTO "finance_setup" ("kind", "code", "name", "type", "rate", "accountId", "serviceId") VALUES ($1, $2, $3, $4, $5, $6, $7) ${conflict} RETURNING "id"`, values);
    if (!rows.length) throw new BadRequestException('الكود متسجل قبل كده');
    return { ok: true };
  }

  @Post(':kind/:id/delete')
  async remove(@Param('kind') kind: string, @Param('id', ParseUUIDPipe) id: string) {
    this.check(kind);
    const [used] = await this.db.query('SELECT 1 AS "x" FROM "finance_setup" WHERE "accountId" = $1 LIMIT 1', [id]);
    if (used) throw new BadRequestException('الحساب مربوط ببنود تانية');
    const [posted] = await this.db.query(
      `SELECT 1 AS "x" FROM "finance_records" r CROSS JOIN LATERAL jsonb_array_elements(r."lines"::jsonb) l
       JOIN "finance_setup" a ON l->>'account' = a."code" || ' - ' || a."name"
       WHERE r."type" = 'journal' AND a."id" = $1 AND a."kind" = 'accounts' LIMIT 1`, [id]);
    if (posted) throw new BadRequestException('الحساب عليه قيود ومينفعش يتمسح');
    await this.db.query('DELETE FROM "finance_setup" WHERE "id" = $1 AND "kind" = $2', [id, kind]);
    return { ok: true };
  }

  private check(kind: string) {
    if (!KINDS.includes(kind)) throw new BadRequestException('نوع غير معروف');
  }
}
