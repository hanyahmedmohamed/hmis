import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';
import { StockService } from './stock.service';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export class CardQ {
  @IsUUID() storeId: string;
  @IsUUID() itemId: string;
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
}
export class StoreQ {
  @IsUUID() storeId: string;
}
export class ExpiryQ {
  @IsUUID() storeId: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1000) days?: number;
}
export class ConsQ {
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
}
type U = { user: { email: string; role: string } };

@Controller('stock-reports')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class StockReportsController {
  constructor(private db: DataSource, private stock: StockService) {}

  @Get('options')
  items() {
    return this.db.query('SELECT "id", "name" FROM "inv_items" WHERE "isActive" ORDER BY "name"');
  }

  @Get('card')
  async card(@Query() q: CardQ, @Req() req: U) {
    await this.stock.assertAccess(req.user, q.storeId, 'view');
    return this.db.query(
      `SELECT * FROM (
         SELECT m."id", m."createdAt", m."type", m."qty", m."unitCost", m."batchNumber", m."note", m."byUser",
                sum(m."qty") OVER (ORDER BY m."createdAt", m."id")::int AS "balance"
         FROM "stock_movements" m WHERE m."storeId" = $1 AND m."itemId" = $2
       ) x
       WHERE ($3::date IS NULL OR x."createdAt" >= $3::date) AND ($4::date IS NULL OR x."createdAt" < $4::date + 1)
       ORDER BY x."createdAt", x."id"`,
      [q.storeId, q.itemId, q.from ?? null, q.to ?? null],
    );
  }

  @Get('balances')
  async balances(@Query() q: StoreQ, @Req() req: U) {
    await this.stock.assertAccess(req.user, q.storeId, 'view');
    return this.db.query(
      `SELECT i."id", i."code", i."name", i."unit", i."minQty", i."avgCost",
              COALESCE(sum(b."qty"), 0)::int AS "qty",
              round(COALESCE(sum(b."qty"), 0) * i."avgCost", 2) AS "value"
       FROM "inv_items" i LEFT JOIN "stock_balances" b ON b."itemId" = i."id" AND b."storeId" = $1
       WHERE i."isActive" GROUP BY i."id" HAVING COALESCE(sum(b."qty"), 0) > 0 OR i."minQty" > 0
       ORDER BY i."name"`,
      [q.storeId],
    );
  }

  @Get('expiry')
  async expiry(@Query() q: ExpiryQ, @Req() req: U) {
    await this.stock.assertAccess(req.user, q.storeId, 'view');
    return this.db.query(
      `SELECT i."name", i."code", b."batchNumber", to_char(b."expiryDate", 'YYYY-MM-DD') AS "expiryDate", b."qty",
              (b."expiryDate" < current_date) AS "expired", (b."expiryDate" - current_date) AS "daysLeft"
       FROM "stock_balances" b JOIN "inv_items" i ON i."id" = b."itemId"
       WHERE b."storeId" = $1 AND b."qty" > 0 AND b."expiryDate" IS NOT NULL AND b."expiryDate" <= current_date + $2::int
       ORDER BY b."expiryDate", i."name"`,
      [q.storeId, q.days ?? 90],
    );
  }

  @Get('consumption')
  @RequirePermissions(Permission.InventoryManage, Permission.AccountsManage)
  consumption(@Query() q: ConsQ) {
    return this.db.query(
      `SELECT d."name" AS "department", i."name" AS "item", i."unit", sum(-m."qty")::int AS "qty",
              round(sum(-m."qty") * i."avgCost", 2) AS "value"
       FROM "stock_movements" m
       JOIN "issue_requests" r ON r."id" = m."refId" AND m."refType" = 'issue_request'
       JOIN "departments" d ON d."id" = r."departmentId"
       JOIN "inv_items" i ON i."id" = m."itemId"
       WHERE m."type" = 'issue'
         AND ($1::date IS NULL OR m."createdAt" >= $1::date) AND ($2::date IS NULL OR m."createdAt" < $2::date + 1)
       GROUP BY d."name", i."id" ORDER BY d."name", i."name"`,
      [q.from ?? null, q.to ?? null],
    );
  }
}