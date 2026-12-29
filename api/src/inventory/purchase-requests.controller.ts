import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsNotEmpty, IsInt, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';
import { DataSource } from 'typeorm';
import { StockService } from './stock.service';

export class PrLineDto {
  @IsUUID() itemId: string;
  @IsInt() @Min(1) qty: number;
  @IsIn(['small', 'big']) unitType: 'small' | 'big';
  @IsOptional() @IsString() note?: string;
}
export class PrDto {
  @IsDateString() requestDate: string;
  @IsString() @IsNotEmpty() department: string;
  @IsString() @IsNotEmpty() requestedByName: string;
  @IsString() @IsNotEmpty() description: string;
  @IsOptional() @IsString() note?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => PrLineDto) lines: PrLineDto[];
}
export class LevelDto {
  @IsArray() @ArrayMinSize(1) @IsUUID('all', { each: true }) userIds: string[];
}
export class StepsDto {
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => LevelDto) levels: LevelDto[];
}
export class NoteDto {
  @IsOptional() @IsString() note?: string;
}
type U = { user: { email: string; role: string } };

@Controller('purchase-requests')
@UseGuards(AuthGuard('jwt'))
export class PurchaseRequestsController {
  constructor(private db: DataSource, private stock: StockService) {}

  // ---------- مستويات الاعتماد (الأدمن) ----------
  @Get('steps')
  steps() {
    return this.db.query(
      'SELECT s."level", s."userId", u."fullName" FROM "purchase_approval_steps" s JOIN "users" u ON u."id" = s."userId" ORDER BY s."level", u."fullName"',
    );
  }

  // بيستبدل كل المستويات: levels[0] = المستوى الأول، وهكذا
  @Put('steps')
  async setSteps(@Body() d: StepsDto, @Req() req: U) {
    if (req.user.role !== 'admin') throw new ForbiddenException('للأدمن بس');
    await this.db.transaction(async (m) => {
      await m.query('DELETE FROM "purchase_approval_steps"');
      for (let i = 0; i < d.levels.length; i++) {
        for (const uid of d.levels[i].userIds) {
          await m.query('INSERT INTO "purchase_approval_steps" ("level", "userId") VALUES ($1, $2) ON CONFLICT DO NOTHING', [i + 1, uid]);
        }
      }
    });
    return { ok: true };
  }

  // ---------- الطلبات ----------
  @Get('options')
  async options(@Req() req: U) {
    const items = await this.db.query('SELECT "id", "name", "unit", "bigUnit", "conversionFactor" FROM "inv_items" WHERE "isActive" ORDER BY "name"');
    const stores =
      req.user.role === 'admin'
        ? await this.db.query('SELECT "id", "name" FROM "stores" WHERE "isActive" ORDER BY "isMain" DESC, "name"')
        : await this.db.query(
            `SELECT s."id", s."name" FROM "stores" s JOIN "store_user_permissions" p ON p."storeId" = s."id" JOIN "users" u ON u."id" = p."userId"
             WHERE u."email" = $1 AND 'request' = ANY(p."actions") AND s."isActive" ORDER BY s."name"`,
            [req.user.email],
          );
    const [me] = await this.db.query('SELECT "fullName" FROM "users" WHERE "email" = $1', [req.user.email]);
    return { items, stores, userName: me?.fullName ?? '' };
  }

  @Get()
  list(@Req() req: U) {
    return this.db.query(
      `SELECT r.*, to_char(r."requestDate", 'YYYY-MM-DD') AS "requestDate", s."name" AS "store",
        (SELECT json_agg(json_build_object('item', i."name", 'qty', COALESCE(l."unitQty", l."qty"), 'unit', COALESCE(l."unit", i."unit"), 'note', l."note") ORDER BY i."name")
           FROM "purchase_request_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE l."requestId" = r."id") AS "lines",
        (SELECT json_agg(json_build_object('level', a."level", 'action', a."action", 'by', a."byUser", 'note', a."note") ORDER BY a."createdAt")
           FROM "purchase_request_actions" a WHERE a."requestId" = r."id") AS "actions",
        (r."status" = 'pending' AND ($2::boolean OR EXISTS (
           SELECT 1 FROM "purchase_approval_steps" st JOIN "users" u ON u."id" = st."userId" WHERE u."email" = $1 AND st."level" = r."currentLevel"))) AS "canAct"
       FROM "purchase_requests" r JOIN "stores" s ON s."id" = r."storeId"
       WHERE $2::boolean OR r."requestedBy" = $1
          OR EXISTS (SELECT 1 FROM "purchase_approval_steps" st JOIN "users" u ON u."id" = st."userId" WHERE u."email" = $1)
       ORDER BY r."createdAt" DESC LIMIT 100`,
      [req.user.email, req.user.role === 'admin'],
    );
  }

  @Post()
  async create(@Body() d: PrDto, @Req() req: U) {
    // مقدم الطلب مش بيختار مخزن: الطلب بيتسجل على المخزن الرئيسي
    const [main] = await this.db.query('SELECT "id" FROM "stores" WHERE "isActive" AND "isMain" LIMIT 1');
    if (!main) throw new BadRequestException('مفيش مخزن رئيسي متحدد. كلّم الأدمن.');
    const [c] = await this.db.query('SELECT count(*)::int AS "n" FROM "purchase_approval_steps"');
    if (!c.n) throw new BadRequestException('الأدمن لسه ما حددش مستويات الاعتماد');
    return this.db.transaction(async (m) => {
      const [r] = await m.query(
        'INSERT INTO "purchase_requests" ("storeId", "note", "requestedBy", "requestDate", "department", "requestedByName", "description") VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING "id"',
        [main.id, d.note ?? null, req.user.email, d.requestDate, d.department.trim(), d.requestedByName.trim(), d.description.trim()],
      );
      for (const l of d.lines) {
        const [item] = await m.query('SELECT "name", "unit", "bigUnit", "conversionFactor" FROM "inv_items" WHERE "id" = $1', [l.itemId]);
        if (!item) throw new BadRequestException('الصنف مش موجود');
        const big = l.unitType === 'big';
        const factor = big ? Number(item.conversionFactor) : 1;
        if (big && (!item.bigUnit || !(factor > 0))) throw new BadRequestException(`الوحدة الكبرى مش متظبطة للصنف ${item.name}`);
        // qty بتتخزن بالوحدة الصغرى عشان أمر التوريد والمخزن يفضلوا شغالين زي ما هم
        const qty = l.qty * factor;
        if (!Number.isInteger(qty)) throw new BadRequestException(`الكمية بعد التحويل لازم تكون رقم صحيح: ${item.name}`);
        await m.query(
          'INSERT INTO "purchase_request_lines" ("requestId", "itemId", "qty", "unit", "unitQty", "note") VALUES ($1, $2, $3, $4, $5, $6)',
          [r.id, l.itemId, qty, big ? item.bigUnit : item.unit, l.qty, l.note ?? null],
        );
      }
      return { id: r.id };
    });
  }

  @Patch(':id/approve')
  approve(@Param('id', ParseUUIDPipe) id: string, @Body() d: NoteDto, @Req() req: U) {
    return this.decide(id, true, d.note, req);
  }

  @Patch(':id/reject')
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() d: NoteDto, @Req() req: U) {
    return this.decide(id, false, d.note, req);
  }

  private async decide(id: string, accept: boolean, note: string | undefined, req: U) {
    await this.db.transaction(async (m) => {
      const [r] = await m.query('SELECT * FROM "purchase_requests" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!r || r.status !== 'pending') throw new BadRequestException('الطلب مش مستني قرار');
      if (req.user.role !== 'admin') {
        const ok = await m.query(
          'SELECT 1 FROM "purchase_approval_steps" st JOIN "users" u ON u."id" = st."userId" WHERE u."email" = $1 AND st."level" = $2',
          [req.user.email, r.currentLevel],
        );
        if (!ok.length) throw new ForbiddenException('مش دورك في الاعتماد');
      }
      await m.query('INSERT INTO "purchase_request_actions" ("requestId", "level", "action", "byUser", "note") VALUES ($1, $2, $3, $4, $5)', [id, r.currentLevel, accept ? 'approved' : 'rejected', req.user.email, note ?? null]);
      if (!accept) {
        await m.query(`UPDATE "purchase_requests" SET "status" = 'rejected' WHERE "id" = $1`, [id]);
        return;
      }
      const [mx] = await m.query('SELECT max("level")::int AS "n" FROM "purchase_approval_steps"');
      if (r.currentLevel >= (mx.n ?? 1)) await m.query(`UPDATE "purchase_requests" SET "status" = 'approved' WHERE "id" = $1`, [id]);
      else await m.query('UPDATE "purchase_requests" SET "currentLevel" = "currentLevel" + 1 WHERE "id" = $1', [id]);
    });
    return { ok: true };
  }
}
