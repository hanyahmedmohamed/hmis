import { BadRequestException, Controller, ForbiddenException, Get, NotFoundException, Param, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';
import { DataSource } from 'typeorm';
import { Permission } from '../users/permission.enum';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LIMIT = 5000;

export class MoreQ {
  @IsOptional() @IsUUID() storeId?: string;
  @IsOptional() @Matches(DATE) from?: string;
  @IsOptional() @Matches(DATE) to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(3650) days?: number;
}

type U = { user: { email: string; role: string; permissions?: string[] } };

// كل قيمة بتروح للقاعدة كـ parameter
class Where {
  readonly params: (string | number)[] = [];
  constructor(private q: MoreQ, private email: string | null) {}

  p(value: string | number) {
    this.params.push(value);
    return `$${this.params.length}`;
  }

  dates(col: string) {
    const day = `(${col}::timestamptz AT TIME ZONE 'Africa/Cairo')::date`;
    let s = '';
    if (this.q.from) s += ` AND ${day} >= ${this.p(this.q.from)}::date`;
    if (this.q.to) s += ` AND ${day} <= ${this.p(this.q.to)}::date`;
    return s;
  }

  // المخزن المختار + المخازن المسموح للمستخدم يشوفها (email = null يعني أدمن)
  store(...cols: string[]) {
    let s = '';
    if (this.q.storeId) {
      const id = this.p(this.q.storeId);
      s += ` AND (${cols.map((c) => `${c} = ${id}::uuid`).join(' OR ')})`;
    }
    if (this.email !== null) {
      const e = this.p(this.email);
      const mine = `SELECT sp."storeId" FROM "store_user_permissions" sp JOIN "users" su ON su.id = sp."userId" WHERE su."email" = ${e} AND 'view' = ANY(sp."actions")`;
      s += ` AND (${cols.map((c) => `${c} IN (${mine})`).join(' OR ')})`;
    }
    return s;
  }

  days() {
    return this.p(this.q.days ?? 90);
  }

  from() {
    return this.p(this.q.from ?? '1900-01-01');
  }

  to() {
    return this.p(this.q.to ?? '2999-12-31');
  }
}

type Filter = 'dates' | 'store' | 'days';
interface Report { title: string; filters: Filter[]; money?: boolean; sql: (w: Where) => string }

const local = (col: string) => `to_char(${col}::timestamptz AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD HH24:MI')`;
const day = (col: string) => `(${col}::timestamptz AT TIME ZONE 'Africa/Cairo')::date`;
const ITEM = `i."code" AS "الكود", i."name" AS "الصنف", i."unit" AS "الوحدة"`;
const STORE = (id: string) => `(SELECT "name" FROM "stores" WHERE id = ${id})`;
const STATUS = (col: string) => `CASE ${col}::text
  WHEN 'pending' THEN 'معلق' WHEN 'approved' THEN 'معتمد' WHEN 'rejected' THEN 'مرفوض' WHEN 'received' THEN 'مستلم'
  WHEN 'partial' THEN 'جزئي' WHEN 'ordered' THEN 'تم الطلب' WHEN 'open' THEN 'مفتوح' WHEN 'closed' THEN 'مغلق'
  WHEN 'submitted' THEN 'مقدم' WHEN 'cancelled' THEN 'ملغي' WHEN 'sent' THEN 'مرسل' WHEN 'done' THEN 'تم' ELSE ${col}::text END`;
const TYPE = `CASE m."type" WHEN 'opening' THEN 'رصيد افتتاحي' WHEN 'receipt' THEN 'استلام' WHEN 'issue' THEN 'صرف'
  WHEN 'transfer_in' THEN 'تحويل وارد' WHEN 'transfer_out' THEN 'تحويل صادر' WHEN 'return_in' THEN 'مرتجع وارد'
  WHEN 'return_out' THEN 'مرتجع صادر' WHEN 'adjust' THEN 'تسوية' WHEN 'custody_out' THEN 'تسليم عهدة'
  WHEN 'custody_return' THEN 'ارتجاع عهدة' WHEN 'consign_in' THEN 'استلام أمانة' WHEN 'consign_return' THEN 'ارتجاع أمانة'
  ELSE m."type" END`;

const REPORTS: Record<string, Report> = {
  shortage: {
    title: 'النواقص (وصلت لحد الطلب)',
    filters: ['store'],
    sql: (w) => `SELECT ${ITEM}, i."minQty" AS "حد الطلب", COALESCE(sum(b."qty"), 0)::int AS "الرصيد",
        (i."minQty" - COALESCE(sum(b."qty"), 0))::int AS "العجز عن حد الطلب"
      FROM "inv_items" i CROSS JOIN "stores" s
        LEFT JOIN "stock_balances" b ON b."itemId" = i.id AND b."storeId" = s.id
      WHERE i."isActive" AND i."minQty" > 0 AND s."isActive" ${w.store('s.id')}
      GROUP BY i.id HAVING COALESCE(sum(b."qty"), 0) <= i."minQty"
      ORDER BY 6 DESC, i."name"`,
  },
  stagnant: {
    title: 'الأصناف الراكدة (بدون صرف)',
    filters: ['store', 'days'],
    sql: (w) => `SELECT ${STORE('b."storeId"')} AS "المخزن", ${ITEM}, sum(b."qty")::int AS "الرصيد",
        round(sum(b."qty") * i."avgCost", 2)::float AS "القيمة",
        (SELECT ${local('max(x."createdAt")')} FROM "stock_movements" x
          WHERE x."itemId" = i.id AND x."storeId" = b."storeId" AND x."type" = 'issue') AS "آخر صرف"
      FROM "stock_balances" b JOIN "inv_items" i ON i.id = b."itemId"
      WHERE b."qty" > 0 ${w.store('b."storeId"')}
        AND NOT EXISTS (SELECT 1 FROM "stock_movements" m WHERE m."itemId" = i.id AND m."storeId" = b."storeId"
          AND m."type" = 'issue' AND m."createdAt" > now() - make_interval(days => ${w.days()}::int))
      GROUP BY b."storeId", i.id ORDER BY 6 DESC`,
  },
  valuation: {
    title: 'تقييم المخزون حسب المخزن والتصنيف',
    filters: ['store'],
    sql: (w) => `SELECT ${STORE('b."storeId"')} AS "المخزن", COALESCE(c."name", 'بدون تصنيف') AS "التصنيف",
        count(DISTINCT i.id)::int AS "عدد الأصناف", round(sum(b."qty" * i."avgCost"), 2)::float AS "القيمة بمتوسط التكلفة الحالي"
      FROM "stock_balances" b JOIN "inv_items" i ON i.id = b."itemId" LEFT JOIN "inv_categories" c ON c.id = i."categoryId"
      WHERE b."qty" > 0 ${w.store('b."storeId"')}
      GROUP BY b."storeId", c."name" ORDER BY 1, 4 DESC`,
  },
  summary: {
    title: 'ملخص حركة الأصناف (أول المدة / وارد / منصرف / آخر المدة)',
    filters: ['store', 'dates'],
    sql: (w) => {
      const from = w.from();
      const to = w.to();
      const d = day('m."createdAt"');
      const inside = `${d} >= ${from}::date`;
      return `SELECT ${STORE('m."storeId"')} AS "المخزن", ${ITEM},
          COALESCE(sum(m."qty") FILTER (WHERE ${d} < ${from}::date), 0)::int AS "رصيد أول المدة",
          COALESCE(sum(m."qty") FILTER (WHERE ${inside} AND m."qty" > 0), 0)::int AS "وارد",
          COALESCE(-sum(m."qty") FILTER (WHERE ${inside} AND m."qty" < 0), 0)::int AS "منصرف",
          sum(m."qty")::int AS "رصيد آخر المدة"
        FROM "stock_movements" m JOIN "inv_items" i ON i.id = m."itemId"
        WHERE ${d} <= ${to}::date ${w.store('m."storeId"')}
        GROUP BY m."storeId", i.id ORDER BY 1, i."name"`;
    },
  },
  movements: {
    title: 'كل حركات المخزن',
    filters: ['store', 'dates'],
    sql: (w) => `SELECT ${local('m."createdAt"')} AS "التاريخ", ${STORE('m."storeId"')} AS "المخزن", ${ITEM}, ${TYPE} AS "النوع",
        m."qty" AS "الكمية", m."batchNumber" AS "الدفعة", m."byUser" AS "بواسطة", m."note" AS "ملاحظة"
      FROM "stock_movements" m JOIN "inv_items" i ON i.id = m."itemId"
      WHERE TRUE ${w.store('m."storeId"')} ${w.dates('m."createdAt"')}
      ORDER BY m."createdAt" DESC`,
  },
  topIssued: {
    title: 'الأصناف الأكثر صرفاً',
    filters: ['store', 'dates'],
    sql: (w) => `SELECT ${ITEM}, sum(-m."qty")::int AS "الكمية المنصرفة", count(*)::int AS "عدد حركات الصرف",
        round(sum(-m."qty") * i."avgCost", 2)::float AS "القيمة بمتوسط التكلفة الحالي"
      FROM "stock_movements" m JOIN "inv_items" i ON i.id = m."itemId"
      WHERE m."type" = 'issue' ${w.store('m."storeId"')} ${w.dates('m."createdAt"')}
      GROUP BY i.id ORDER BY 4 DESC`,
  },
  transfers: {
    title: 'التحويلات بين المخازن',
    filters: ['store', 'dates'],
    sql: (w) => `SELECT ${local('t."createdAt"')} AS "التاريخ", ${STORE('t."fromStoreId"')} AS "من مخزن", ${STORE('t."toStoreId"')} AS "إلى مخزن",
        ${ITEM}, l."qty" AS "الكمية", ${STATUS('t."status"')} AS "الحالة", t."createdBy" AS "بواسطة", t."receivedBy" AS "المستلم"
      FROM "store_transfers" t JOIN "store_transfer_lines" l ON l."transferId" = t.id JOIN "inv_items" i ON i.id = l."itemId"
      WHERE TRUE ${w.store('t."fromStoreId"', 't."toStoreId"')} ${w.dates('t."createdAt"')}
      ORDER BY t."createdAt" DESC`,
  },
  adjustments: {
    title: 'التسويات',
    filters: ['store', 'dates'],
    sql: (w) => `SELECT ${local('a."createdAt"')} AS "التاريخ", ${STORE('a."storeId"')} AS "المخزن", ${ITEM}, l."qty" AS "الكمية",
        a."reason" AS "السبب", ${STATUS('a."status"')} AS "الحالة", a."createdBy" AS "بواسطة", a."decidedBy" AS "المعتمد"
      FROM "stock_adjustments" a JOIN "stock_adjustment_lines" l ON l."adjustmentId" = a.id JOIN "inv_items" i ON i.id = l."itemId"
      WHERE TRUE ${w.store('a."storeId"')} ${w.dates('a."createdAt"')}
      ORDER BY a."createdAt" DESC`,
  },
  stocktakes: {
    title: 'فروق الجرد',
    filters: ['store', 'dates'],
    sql: (w) => `SELECT ${local('s."createdAt"')} AS "تاريخ الجرد", ${STORE('s."storeId"')} AS "المخزن", ${ITEM}, l."batchNumber" AS "الدفعة",
        l."systemQty" AS "رصيد النظام", l."countedQty" AS "الفعلي", (l."countedQty" - l."systemQty") AS "الفرق", ${STATUS('s."status"')} AS "الحالة"
      FROM "stocktakes" s JOIN "stocktake_lines" l ON l."stocktakeId" = s.id JOIN "inv_items" i ON i.id = l."itemId"
      WHERE l."countedQty" <> l."systemQty" ${w.store('s."storeId"')} ${w.dates('s."createdAt"')}
      ORDER BY s."createdAt" DESC`,
  },
  returns: {
    title: 'المرتجعات',
    filters: ['store', 'dates'],
    sql: (w) => `SELECT ${local('r."createdAt"')} AS "التاريخ", ${STORE('r."storeId"')} AS "المخزن",
        (SELECT "name" FROM "inv_suppliers" WHERE id = r."supplierId") AS "المورد", ${ITEM}, l."qty" AS "الكمية",
        r."reason" AS "السبب", ${STATUS('r."status"')} AS "الحالة", r."createdBy" AS "بواسطة"
      FROM "stock_returns" r JOIN "stock_return_lines" l ON l."returnId" = r.id JOIN "inv_items" i ON i.id = l."itemId"
      WHERE TRUE ${w.store('r."storeId"', 'r."toStoreId"')} ${w.dates('r."createdAt"')}
      ORDER BY r."createdAt" DESC`,
  },
  custody: {
    title: 'العهد لدى الأطباء',
    filters: ['store'],
    sql: (w) => `SELECT ${STORE('c."storeId"')} AS "المخزن",
        (SELECT u."fullName" FROM "doctors" d JOIN "users" u ON u.id = d."userId" WHERE d.id = c."doctorId") AS "الطبيب",
        ${ITEM}, c."batchNumber" AS "الدفعة", c."qty" AS "المسلم", c."consumedQty" AS "المستهلك", c."returnedQty" AS "المرتجع",
        c."pendingQty" AS "تحت الاعتماد", (c."qty" - c."consumedQty" - c."returnedQty") AS "المتبقي", ${local('c."createdAt"')} AS "تاريخ التسليم"
      FROM "custody_lines" c JOIN "inv_items" i ON i.id = c."itemId"
      WHERE c."qty" - c."consumedQty" - c."returnedQty" > 0 ${w.store('c."storeId"')}
      ORDER BY 2, i."name"`,
  },
  consignments: {
    title: 'بضاعة الأمانة',
    filters: ['store', 'dates'],
    money: true,
    sql: (w) => `SELECT ${local('c."createdAt"')} AS "التاريخ", c."docNo" AS "رقم المستند", ${STORE('c."storeId"')} AS "المخزن",
        (SELECT "name" FROM "inv_suppliers" WHERE id = c."supplierId") AS "المورد", ${ITEM}, c."qty" AS "المستلم",
        c."returnedQty" AS "المرتجع", c."unitCost"::float AS "تكلفة الوحدة"
      FROM "consignment_lines" c JOIN "inv_items" i ON i.id = c."itemId"
      WHERE TRUE ${w.store('c."storeId"')} ${w.dates('c."createdAt"')}
      ORDER BY c."createdAt" DESC`,
  },
  purchaseOrders: {
    title: 'أوامر الشراء والكميات المتبقية',
    filters: ['store', 'dates'],
    money: true,
    sql: (w) => `SELECT ${local('o."createdAt"')} AS "التاريخ", s."name" AS "المورد", ${STORE('o."storeId"')} AS "المخزن", ${ITEM},
        l."qty" AS "المطلوب", l."receivedQty" AS "المستلم", (l."qty" - l."receivedQty") AS "المتبقي",
        l."unitPrice"::float AS "سعر الوحدة", round(l."qty" * l."unitPrice", 2)::float AS "قيمة الطلب", ${STATUS('o."status"')} AS "الحالة"
      FROM "purchase_orders" o JOIN "purchase_order_lines" l ON l."orderId" = o.id JOIN "inv_items" i ON i.id = l."itemId"
        LEFT JOIN "inv_suppliers" s ON s.id = o."supplierId"
      WHERE TRUE ${w.store('o."storeId"')} ${w.dates('o."createdAt"')}
      ORDER BY o."createdAt" DESC`,
  },
};

// تقارير المشتريات والأمانة للأدمن أو المخازن/الحسابات بس
const seesMoney = (u: U['user']) =>
  u.role === 'admin' || !!u.permissions?.some((p) => p === Permission.InventoryManage || p === Permission.AccountsManage);

@Controller('stock-reports/more')
@UseGuards(AuthGuard('jwt'))
export class MoreStockReportsController {
  constructor(private db: DataSource) {}

  @Get()
  list(@Req() req: U) {
    return Object.entries(REPORTS)
      .filter(([, r]) => !r.money || seesMoney(req.user))
      .map(([key, r]) => ({ key, title: r.title, filters: r.filters }));
  }

  @Get(':key')
  async run(@Param('key') key: string, @Query() q: MoreQ, @Req() req: U) {
    const report = Object.hasOwn(REPORTS, key) ? REPORTS[key] : undefined;
    if (!report) throw new NotFoundException('التقرير غير موجود');
    if (report.money && !seesMoney(req.user)) throw new ForbiddenException('مفيش صلاحية على التقرير ده');
    if (q.from && q.to && q.from > q.to) throw new BadRequestException('تاريخ البداية بعد تاريخ النهاية');
    const where = new Where(q, req.user.role === 'admin' ? null : req.user.email);
    const rows: Record<string, unknown>[] = await this.db.query(
      `SELECT * FROM (${report.sql(where)}) report LIMIT ${LIMIT + 1}`,
      where.params,
    );
    return { rows: rows.slice(0, LIMIT), truncated: rows.length > LIMIT };
  }
}
