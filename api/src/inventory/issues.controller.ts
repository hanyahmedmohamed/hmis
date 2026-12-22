import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsOptional, IsUUID, Min, ValidateNested } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { StockService } from './stock.service';

export class IssueLineDto {
  @IsUUID() itemId: string;
  @IsInt() @Min(1) qty: number;
}
export class IssueRequestDto {
  @IsUUID() storeId: string; // المخزن المطلوب منه
  @IsOptional() @IsUUID() toStoreId?: string; // المخزن الطالب
  @IsOptional() @IsUUID() departmentId?: string; // أو الإدارة الطالبة
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => IssueLineDto) lines: IssueLineDto[];
}
export class PartLineDto {
  @IsUUID() lineId: string;
  @IsInt() @Min(0) qty: number;
}
export class DoIssueDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => PartLineDto) lines: PartLineDto[];
}
type U = { user: { email: string; role: string } };
type Req_ = { id: string; storeId: string; toStoreId: string | null; departmentId: string | null };

@Controller('issues')
@UseGuards(AuthGuard('jwt'))
export class IssuesController {
  constructor(private db: DataSource, private stock: StockService) {}

  @Get('options')
  async options(@Req() req: U) {
    const admin = req.user.role === 'admin';
    const [stores, items, departments] = await Promise.all([
      this.db.query('SELECT "id", "name" FROM "stores" WHERE "isActive" ORDER BY "isMain" DESC, "name"'),
      this.db.query('SELECT "id", "name", "unit" FROM "inv_items" WHERE "isActive" ORDER BY "name"'),
      this.db.query('SELECT "id", "name" FROM "departments" WHERE "isActive" ORDER BY "name"'),
    ]);
    const mine: { storeId: string; actions: string[] }[] = await this.db.query(
      'SELECT p."storeId", p."actions" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1',
      [req.user.email],
    );
    const has = (a: string) => (admin ? stores.map((s: { id: string }) => s.id) : mine.filter((p) => p.actions.includes(a)).map((p) => p.storeId));
    const [dep] = await this.db.query(
      `SELECT d."id", d."name" FROM "employees" e JOIN "users" u ON u."id" = e."userId"
       JOIN "departments" d ON lower(d."name") = lower(trim(e."department")) WHERE u."email" = $1`,
      [req.user.email],
    );
    return {
      stores, items,
      requestStoreIds: has('request'),
      issueStoreIds: has('issue'),
      receiveStoreIds: has('receive'),
      approveStoreIds: has('approve'),
      myDepartment: dep ?? null,
      departments: admin ? departments : dep ? [dep] : [],
    };
  }

  @Get('requests')
  list(@Req() req: U) {
    return this.db.query(
      `SELECT r.*, d."name" AS "department", s."name" AS "store", t."name" AS "toStore",
        (SELECT json_agg(json_build_object('id', l."id", 'item', i."name", 'qty', l."qty", 'issuedQty', l."issuedQty") ORDER BY i."name")
           FROM "issue_request_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE l."requestId" = r."id") AS "lines",
        (SELECT json_agg(json_build_object('id', sh."id", 'status', sh."status", 'createdAt', sh."createdAt",
            'lines', (SELECT json_agg(json_build_object('item', i2."name", 'qty', sl."qty")) FROM "issue_shipment_lines" sl JOIN "inv_items" i2 ON i2."id" = sl."itemId" WHERE sl."shipmentId" = sh."id"))
            ORDER BY sh."createdAt" DESC)
           FROM "issue_shipments" sh WHERE sh."requestId" = r."id") AS "shipments"
       FROM "issue_requests" r
       JOIN "stores" s ON s."id" = r."storeId"
       LEFT JOIN "stores" t ON t."id" = r."toStoreId"
       LEFT JOIN "departments" d ON d."id" = r."departmentId"
       WHERE $2::boolean OR r."requestedBy" = $1
          OR r."storeId" IN (SELECT p."storeId" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1)
          OR r."toStoreId" IN (SELECT p."storeId" FROM "store_user_permissions" p JOIN "users" u ON u."id" = p."userId" WHERE u."email" = $1)
       ORDER BY r."createdAt" DESC LIMIT 100`,
      [req.user.email, req.user.role === 'admin'],
    );
  }

  @Post('requests')
  async create(@Body() d: IssueRequestDto, @Req() req: U) {
    if (!!d.toStoreId === !!d.departmentId) throw new BadRequestException('اختار مخزن طالب أو إدارة (واحد بس)');
    if (d.toStoreId) {
      if (d.toStoreId === d.storeId) throw new BadRequestException('المخزن الطالب هو نفسه المطلوب منه');
      await this.stock.assertAccess(req.user, d.toStoreId, 'request');
    } else if (req.user.role !== 'admin') {
      const [dep] = await this.db.query(
        `SELECT d."id" FROM "employees" e JOIN "users" u ON u."id" = e."userId" JOIN "departments" d ON lower(d."name") = lower(trim(e."department")) WHERE u."email" = $1`,
        [req.user.email],
      );
      if (!dep || dep.id !== d.departmentId) throw new ForbiddenException('دي مش إدارتك');
    }
    return this.db.transaction(async (m) => {
      const [r] = await m.query(
        'INSERT INTO "issue_requests" ("departmentId", "toStoreId", "storeId", "requestedBy") VALUES ($1, $2, $3, $4) RETURNING "id"',
        [d.departmentId ?? null, d.toStoreId ?? null, d.storeId, req.user.email],
      );
      for (const l of d.lines) await m.query('INSERT INTO "issue_request_lines" ("requestId", "itemId", "qty") VALUES ($1, $2, $3)', [r.id, l.itemId, l.qty]);
      return { id: r.id };
    });
  }

  @Patch('requests/:id/reject')
  async reject(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    const [r] = await this.db.query('SELECT "storeId" FROM "issue_requests" WHERE "id" = $1', [id]);
    if (!r) throw new BadRequestException('الطلب مش موجود');
    await this.stock.assertAccess(req.user, r.storeId, 'issue');
    const rows = await this.db.query(`UPDATE "issue_requests" SET "status" = 'rejected', "decidedBy" = $2 WHERE "id" = $1 AND "status" = 'pending' RETURNING "id"`, [id, req.user.email]);
    if (!rows.length) throw new BadRequestException('الطلب مش في الانتظار (اتصرف منه جزء)');
    return { ok: true };
  }

  @Patch('requests/:id/approve')
  async approve(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    const [r] = await this.db.query('SELECT "storeId" FROM "issue_requests" WHERE "id" = $1', [id]);
    if (!r) throw new BadRequestException('الطلب مش موجود');
    await this.stock.assertAccess(req.user, r.storeId, 'approve');
    const rows = await this.db.query(`WITH u AS (UPDATE "issue_requests" SET "approvedBy" = $2 WHERE "id" = $1 AND "status" = 'pending' AND "departmentId" IS NOT NULL AND "approvedBy" IS NULL RETURNING "id") SELECT "id" FROM u`, [id, req.user.email]);
    if (!rows.length) throw new BadRequestException('الطلب مش مستني اعتماد');
    return { ok: true };
  }

  // إغلاق: المتبقي مش هيتصرف. الشحنات اللي في الطريق تتستلم عادي
  @Patch('requests/:id/close')
  async close(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    const [r] = await this.db.query('SELECT "storeId" FROM "issue_requests" WHERE "id" = $1', [id]);
    if (!r) throw new BadRequestException('الطلب مش موجود');
    await this.stock.assertAccess(req.user, r.storeId, 'issue');
    const rows = await this.db.query(`WITH u AS (UPDATE "issue_requests" SET "status" = 'closed', "decidedBy" = $2 WHERE "id" = $1 AND "status" IN ('pending', 'partial') RETURNING "id") SELECT "id" FROM u`, [id, req.user.email]);
    if (!rows.length) throw new BadRequestException('الطلب مش مفتوح');
    return { ok: true };
  }

  // صرف جزئي: lines = الكمية اللي هتتصرف لكل سطر دلوقتي
  @Post('requests/:id/issue')
  async issue(@Param('id', ParseUUIDPipe) id: string, @Body() d: DoIssueDto, @Req() req: U) {
    await this.db.transaction(async (m) => {
      const [r] = await m.query('SELECT * FROM "issue_requests" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!r) throw new BadRequestException('الطلب مش موجود');
      if (r.status !== 'pending' && r.status !== 'partial') throw new BadRequestException('الطلب ده مش مستني صرف');
      await this.stock.assertAccess(req.user, r.storeId, 'issue', m);
      if (r.departmentId && !r.approvedBy) throw new BadRequestException('طلب الإدارة لازم يتعتمد الأول');
      await this.doIssue(m, r, d.lines, req.user.email);
    });
    return { ok: true };
  }

  // المخزن الطالب يأكد استلام الشحنة
  @Patch('shipments/:id/receive')
  receive(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    return this.decideShipment(id, true, req);
  }

  // أو يرفضها فترجع للمخزن المرسل
  @Patch('shipments/:id/reject')
  reject_(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    return this.decideShipment(id, false, req);
  }

  private async decideShipment(id: string, accept: boolean, req: U) {
    await this.db.transaction(async (m) => {
      const [sh] = await m.query('SELECT * FROM "issue_shipments" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!sh || sh.status !== 'sent') throw new BadRequestException('الشحنة دي مش في الطريق');
      const [r] = await m.query('SELECT * FROM "issue_requests" WHERE "id" = $1 FOR UPDATE', [sh.requestId]);
      await this.stock.assertAccess(req.user, r.toStoreId, 'receive', m);
      const lines: { lineId: string; itemId: string; batchNumber: string; expiryDate: string | null; qty: number }[] = await m.query(
        `SELECT "lineId", "itemId", "batchNumber", to_char("expiryDate", 'YYYY-MM-DD') AS "expiryDate", "qty" FROM "issue_shipment_lines" WHERE "shipmentId" = $1`,
        [id],
      );
      for (const l of lines) {
        if (accept) {
          await this.stock.move(m, { storeId: r.toStoreId, itemId: l.itemId, qty: l.qty, type: 'transfer_in', batchNumber: l.batchNumber, expiryDate: l.expiryDate, refType: 'issue_shipment', refId: id, byUser: req.user.email });
        } else {
          await this.stock.move(m, { storeId: r.storeId, itemId: l.itemId, qty: l.qty, type: 'return_in', batchNumber: l.batchNumber, expiryDate: l.expiryDate, refType: 'issue_shipment', refId: id, note: 'رفض استلام', byUser: req.user.email });
          await m.query('UPDATE "issue_request_lines" SET "issuedQty" = "issuedQty" - $2 WHERE "id" = $1', [l.lineId, l.qty]);
        }
      }
      await m.query(`UPDATE "issue_shipments" SET "status" = $2, "decidedBy" = $3, "decidedAt" = now() WHERE "id" = $1`, [id, accept ? 'received' : 'rejected', req.user.email]);
      if (!accept) await this.refreshStatus(m, r.id, req.user.email);
    });
    return { ok: true };
  }

  private async refreshStatus(m: EntityManager, requestId: string, by: string) {
    const [c] = await m.query('SELECT bool_and("issuedQty" >= "qty") AS "done", bool_or("issuedQty" > 0) AS "any" FROM "issue_request_lines" WHERE "requestId" = $1', [requestId]);
    const status = !c.any ? 'pending' : c.done ? 'issued' : 'partial';
    await m.query(`UPDATE "issue_requests" SET "status" = $2, "decidedBy" = $3 WHERE "id" = $1 AND "status" <> 'closed'`, [requestId, status, by]);
  }

  private async doIssue(m: EntityManager, r: Req_, only: { lineId: string; qty: number }[], by: string) {
    const lines: { id: string; itemId: string; qty: number; issuedQty: number }[] = await m.query('SELECT "id", "itemId", "qty", "issuedQty" FROM "issue_request_lines" WHERE "requestId" = $1 FOR UPDATE', [r.id]);
    const [dep] = r.departmentId ? await m.query('SELECT "name" FROM "departments" WHERE "id" = $1', [r.departmentId]) : [null];
    let shipId: string | null = null;
    let total = 0;
    for (const l of lines) {
      const left = l.qty - l.issuedQty;
      const want = only.find((o) => o.lineId === l.id)?.qty ?? 0;
      if (want > left) throw new BadRequestException('الكمية أكبر من المتبقي في الطلب');
      if (want <= 0) continue;
      if (!r.toStoreId) {
        await this.stock.issueFefo(m, { storeId: r.storeId, itemId: l.itemId, qty: want, type: 'issue', refType: 'issue_request', refId: r.id, note: dep?.name, byUser: by });
      } else {
        if (!shipId) {
          const [s] = await m.query('INSERT INTO "issue_shipments" ("requestId", "sentBy") VALUES ($1, $2) RETURNING "id"', [r.id, by]);
          shipId = s.id as string;
        }
        let rest = want;
        const batches: { batchNumber: string; expiryDate: string | null; qty: number }[] = await m.query(
          `SELECT "batchNumber", to_char("expiryDate", 'YYYY-MM-DD') AS "expiryDate", "qty" FROM "stock_balances"
           WHERE "storeId" = $1 AND "itemId" = $2 AND "qty" > 0 AND ("expiryDate" IS NULL OR "expiryDate" >= current_date)
           ORDER BY "expiryDate" NULLS LAST, "batchNumber" FOR UPDATE`,
          [r.storeId, l.itemId],
        );
        for (const b of batches) {
          if (rest <= 0) break;
          const n = Math.min(rest, b.qty);
          await this.stock.move(m, { storeId: r.storeId, itemId: l.itemId, qty: -n, type: 'transfer_out', batchNumber: b.batchNumber, expiryDate: b.expiryDate, refType: 'issue_shipment', refId: shipId, byUser: by });
          await m.query('INSERT INTO "issue_shipment_lines" ("shipmentId", "lineId", "itemId", "batchNumber", "expiryDate", "qty") VALUES ($1, $2, $3, $4, $5::date, $6)', [shipId, l.id, l.itemId, b.batchNumber, b.expiryDate, n]);
          rest -= n;
        }
        if (rest > 0) throw new BadRequestException('الرصيد مش كفاية لواحد من الأصناف');
      }
      await m.query('UPDATE "issue_request_lines" SET "issuedQty" = "issuedQty" + $2 WHERE "id" = $1', [l.id, want]);
      total += want;
    }
    if (total <= 0) throw new BadRequestException('اكتب كمية لصنف واحد على الأقل');
    await this.refreshStatus(m, r.id, by);
  }
}