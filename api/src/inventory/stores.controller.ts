import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsArray, IsIn, IsString, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { Role } from '../users/role.enum';
import { STORE_ACTIONS, StockService, StoreAction } from './stock.service';

export class StoreDto {
  @IsString() @MinLength(2) name: string;
}
export class StorePermsDto {
  @IsArray() @IsIn(STORE_ACTIONS, { each: true }) actions: StoreAction[];
}
type U = { user: { email: string; role: string } };

@Controller('stores')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class StoresController {
  constructor(private db: DataSource, private stock: StockService) {}

  // المخازن اللي المستخدم يقدر يشوفها (الأدمن كلها)
  @Get()
  mine(@Req() req: U) {
    if (req.user.role === 'admin') return this.db.query('SELECT * FROM "stores" ORDER BY "isMain" DESC, "name"');
    return this.db.query(
      `SELECT s.*, p."actions" FROM "stores" s JOIN "store_user_permissions" p ON p."storeId" = s."id" JOIN "users" u ON u."id" = p."userId"
       WHERE u."email" = $1 AND s."isActive" ORDER BY s."name"`,
      [req.user.email],
    );
  }

  @Post() @Roles(Role.Admin)
  async create(@Body() d: StoreDto) {
    const rows = await this.db.query('INSERT INTO "stores" ("name") VALUES ($1) ON CONFLICT DO NOTHING RETURNING "id"', [d.name.trim()]);
    if (!rows.length) throw new BadRequestException('المخزن موجود قبل كده');
    return rows[0];
  }

  @Get(':id/permissions') @Roles(Role.Admin)
  perms(@Param('id', ParseUUIDPipe) id: string) {
    return this.db.query(
      'SELECT u."id" AS "userId", u."fullName", u."email", p."actions" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE p."storeId" = $1 ORDER BY u."fullName"',
      [id],
    );
  }

  // actions فاضية = شيل المستخدم من المخزن
  @Put(':id/permissions/:userId') @Roles(Role.Admin)
  async setPerms(@Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string, @Body() d: StorePermsDto) {
    if (!d.actions.length) {
      await this.db.query('DELETE FROM "store_user_permissions" WHERE "storeId" = $1 AND "userId" = $2', [id, userId]);
    } else {
      await this.db.query(
        'INSERT INTO "store_user_permissions" ("storeId", "userId", "actions") VALUES ($1, $2, $3) ON CONFLICT ("storeId", "userId") DO UPDATE SET "actions" = $3',
        [id, userId, d.actions],
      );
    }
    return { ok: true };
  }

  @Get(':id/stock')
  async stockOf(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    await this.stock.assertAccess(req.user, id, 'view');
    return this.db.query(
      `SELECT i."id" AS "itemId", i."code", i."name", i."unit", b."batchNumber", b."expiryDate", b."qty", i."avgCost"
       FROM "stock_balances" b JOIN "inv_items" i ON i."id" = b."itemId" WHERE b."storeId" = $1 AND b."qty" > 0
       ORDER BY i."name", b."expiryDate" NULLS LAST`,
      [id],
    );
  }


  @Get('departments/all')
  departments() {
    return this.db.query('SELECT * FROM "departments" WHERE "isActive" ORDER BY "name"');
  }

   @Get('users/all') @Roles(Role.Admin)
  users() {
    return this.db.query('SELECT "id", "fullName", "email" FROM "users" WHERE "isActive" ORDER BY "fullName"');
  }


}