export interface Filters { from?: string; to?: string; account?: string }

// كل قيمة بتروح للقاعدة كـ parameter
export class Where {
  readonly params: string[] = [];
  constructor(private f: Filters) {}
  private p(v: string) { this.params.push(v); return `$${this.params.length}`; }
  from() { return this.p(this.f.from ?? '1900-01-01') + '::date'; }
  to() { return this.p(this.f.to ?? '2999-12-31') + '::date'; }
  // col لازم تكون تاريخ (date)
  between(col: string) { return `${col} BETWEEN ${this.from()} AND ${this.to()}`; }
  account(col: string) { return this.f.account ? ` AND ${col} ILIKE '%' || ${this.p(this.f.account)} || '%'` : ''; }
}

export interface Report { group: string; title: string; filters: ('dates' | 'account')[]; sql: (w: Where) => string }

const day = (col: string) => `(${col}::timestamptz AT TIME ZONE 'Africa/Cairo')::date`;
const txt = (col: string) => `to_char(${col}, 'YYYY-MM-DD')`;
const PATIENT = `p."mrn" AS "رقم الملف", p."fullName" AS "المريض"`;
const SIGNED = `CASE WHEN r."kind" = 'refund' THEN -r."amount" ELSE r."amount" END`;
const STATUS = `CASE f."status" WHEN 'approved' THEN 'معتمد' WHEN 'rejected' THEN 'مرفوض' ELSE 'في انتظار الاعتماد' END`;

// تحصيل المرضى الفعلي: دفعات الفواتير (من غير خصم تحت الحساب) + الإيصالات
const PATIENT_CASH = `(
  SELECT x."paidAt"::timestamptz AS at, i."patientId", i."number" AS doc, 'دفعة فاتورة' AS kind, x."method" AS method, x."amount" AS amount, NULL::text AS by_user
    FROM "payments" x JOIN "invoices" i ON i.id = x."invoiceId" WHERE x."method" <> 'deposit'
  UNION ALL
  SELECT r."createdAt", r."patientId", r."number", CASE WHEN r."kind" = 'refund' THEN 'رد مبلغ' WHEN r."admissionId" IS NULL THEN 'إيصال خارجي' ELSE 'تحت الحساب' END,
    NULL, ${SIGNED}, r."createdBy"::text FROM "receipts" r
)`;

// كل حركة نقدية مسجلة في النظام (نفس حساب شاشة الحسابات)
const CASH = `(
  SELECT ${day('at')} AS d, 'تحصيل مرضى' AS source, amount AS cash_in, 0 AS cash_out FROM ${PATIENT_CASH} pc
  UNION ALL SELECT "insurerCollectedAt", 'تحصيل تأمين/شركات', "insurerShare", 0 FROM "invoices" WHERE "insurerCollectedAt" IS NOT NULL AND "status" <> 'void'
  UNION ALL SELECT ${day('"createdAt"')}, 'مدفوعات موردين', 0, "amount" FROM "inv_payments"
  UNION ALL SELECT "date", 'مصروفات', 0, "amount" FROM "expenses"
)`;

// الإيراد المستحق: الفواتير + الإيصالات الخارجية (اللي مالهاش فاتورة)
const REVENUE = `(
  SELECT ${day('"createdAt"')} AS d, 'فواتير' AS source, "total" AS amount FROM "invoices" WHERE "status" <> 'void'
  UNION ALL SELECT ${day('r."createdAt"')}, 'إيصالات خارجية', ${SIGNED} FROM "receipts" r WHERE r."admissionId" IS NULL
)`;

// سطور القيود المعتمدة بس
const LINES = `(
  SELECT f."date" AS d, f."title", f."ref", trim(l->>'account') AS account,
    COALESCE((l->>'debit')::numeric, 0) AS debit, COALESCE((l->>'credit')::numeric, 0) AS credit, f."createdAt" AS created
  FROM "finance_records" f CROSS JOIN LATERAL jsonb_array_elements(f."lines"::jsonb) l
  WHERE f."type" = 'journal' AND f."status" = 'approved'
)`;

const AGE = `((now() AT TIME ZONE 'Africa/Cairo')::date - ${day('i."createdAt"')})`;
const DUE = `(i."total" - i."insurerShare" - i."paid")`;

const records = (group: string, title: string, types: string[]): Report => ({
  group, title, filters: ['dates'],
  sql: (w) => `SELECT ${txt('f."date"')} AS "التاريخ",
      CASE f."type" WHEN 'payments' THEN 'مدفوعات' WHEN 'receipts' THEN 'مقبوضات' WHEN 'cheques-in' THEN 'ورقة قبض' WHEN 'cheques-out' THEN 'ورقة دفع'
        WHEN 'discount-notes' THEN 'إشعار خصم' ELSE 'حركة أصل' END AS "النوع",
      f."party" AS "الجهة", f."title" AS "البيان", f."ref" AS "المستند", ${txt('f."dueDate"')} AS "الاستحقاق", f."amount"::float AS "المبلغ", ${STATUS} AS "الحالة"
    FROM "finance_records" f WHERE f."type" IN (${types.map((t) => `'${t}'`).join(',')}) AND ${w.between('f."date"')}
    ORDER BY f."date" DESC`,
});

const balances = (title: string, detailed: boolean): Report => ({
  group: 'الحسابات العامة', title, filters: ['dates', 'account'],
  sql: (w) => {
    const from = w.from();
    const to = w.to();
    const net = (cond: string) => `COALESCE(sum(debit - credit) FILTER (WHERE ${cond}), 0)::float`;
    const columns = detailed
      ? `${net(`d < ${from}`)} AS "رصيد أول المدة",
         COALESCE(sum(debit) FILTER (WHERE d >= ${from}), 0)::float AS "مدين الفترة",
         COALESCE(sum(credit) FILTER (WHERE d >= ${from}), 0)::float AS "دائن الفترة",
         ${net('TRUE')} AS "رصيد آخر المدة (مدين موجب)"`
      : `sum(debit)::float AS "إجمالي المدين", sum(credit)::float AS "إجمالي الدائن", ${net('TRUE')} AS "الرصيد (مدين موجب)"`;
    // الإجمالي حركة الفترة بس، والتفصيلي بيحسب رصيد أول المدة
    const range = detailed ? `d <= ${to}` : `d BETWEEN ${from} AND ${to}`;
    return `SELECT account AS "الحساب", ${columns} FROM ${LINES} x WHERE ${range} ${w.account('account')} GROUP BY account ORDER BY account`;
  },
});

export const REPORTS: Record<string, Report> = {
  cashIncome: {
    group: 'الخزينة', title: 'دخل الخزينة', filters: ['dates'],
    sql: (w) => `SELECT ${txt(day('at'))} AS "التاريخ", c.doc AS "المستند", ${PATIENT}, c.kind AS "النوع", c.method AS "طريقة الدفع", c.amount::float AS "المبلغ"
      FROM ${PATIENT_CASH} c JOIN "patients" p ON p.id = c."patientId" WHERE ${w.between(day('at'))} ORDER BY at DESC`,
  },
  cashByUser: {
    group: 'الخزينة', title: 'دخل الخزينة للمستخدم', filters: ['dates'],
    sql: (w) => `SELECT COALESCE(by_user, 'غير مسجل (دفعات الفواتير)') AS "المستخدم", count(*)::int AS "عدد الحركات", sum(amount)::float AS "الصافي"
      FROM ${PATIENT_CASH} c WHERE ${w.between(day('at'))} GROUP BY by_user ORDER BY 3 DESC`,
  },
  cashflow: {
    group: 'الخزينة', title: 'التدفقات النقدية', filters: ['dates'],
    sql: (w) => `SELECT ${txt('d')} AS "التاريخ", source AS "المصدر", sum(cash_in)::float AS "داخل", sum(cash_out)::float AS "خارج", sum(cash_in - cash_out)::float AS "الصافي"
      FROM ${CASH} c WHERE ${w.between('d')} GROUP BY d, source ORDER BY d DESC, source`,
  },
  payments: records('الخزينة', 'المدفوعات (المسجلة يدوياً)', ['payments']),
  receipts: records('الخزينة', 'المقبوضات (المسجلة يدوياً)', ['receipts']),
  paymentsReceipts: records('الخزينة', 'المدفوعات / المقبوضات', ['payments', 'receipts']),
  notesIn: records('الخزينة', 'أوراق القبض', ['cheques-in']),
  notesOut: records('الخزينة', 'أوراق الدفع', ['cheques-out']),

  patientPayments: {
    group: 'المرضى', title: 'مدفوعات المرضى', filters: ['dates'],
    sql: (w) => `SELECT ${PATIENT}, count(*)::int AS "عدد الدفعات", sum(c.amount)::float AS "إجمالي المدفوع"
      FROM ${PATIENT_CASH} c JOIN "patients" p ON p.id = c."patientId" WHERE c.kind <> 'رد مبلغ' AND ${w.between(day('at'))}
      GROUP BY p.id ORDER BY 4 DESC`,
  },
  patientRefunds: {
    group: 'المرضى', title: 'مردودات المرضى', filters: ['dates'],
    sql: (w) => `SELECT ${txt(day('r."createdAt"'))} AS "التاريخ", r."number" AS "الإيصال", ${PATIENT}, r."amount"::float AS "المبلغ", r."createdBy" AS "بواسطة"
      FROM "receipts" r JOIN "patients" p ON p.id = r."patientId" WHERE r."kind" = 'refund' AND ${w.between(day('r."createdAt"'))} ORDER BY r."createdAt" DESC`,
  },
  patientBalances: {
    group: 'المرضى', title: 'متبقيات المرضى (من الفواتير)', filters: ['dates'],
    sql: (w) => `SELECT ${txt(day('i."createdAt"'))} AS "التاريخ", i."number" AS "الفاتورة", ${PATIENT}, i."total"::float AS "الإجمالي",
        i."insurerShare"::float AS "حصة الجهة", i."paid"::float AS "المدفوع", ${DUE}::float AS "المتبقي"
      FROM "invoices" i JOIN "patients" p ON p.id = i."patientId" WHERE i."status" <> 'void' AND ${DUE} > 0 AND ${w.between(day('i."createdAt"'))}
      ORDER BY 8 DESC`,
  },
  aging: {
    group: 'المرضى', title: 'أعمار ديون المرضى', filters: [],
    sql: () => `SELECT ${PATIENT},
        COALESCE(sum(${DUE}) FILTER (WHERE ${AGE} <= 30), 0)::float AS "0 - 30 يوم",
        COALESCE(sum(${DUE}) FILTER (WHERE ${AGE} BETWEEN 31 AND 60), 0)::float AS "31 - 60",
        COALESCE(sum(${DUE}) FILTER (WHERE ${AGE} BETWEEN 61 AND 90), 0)::float AS "61 - 90",
        COALESCE(sum(${DUE}) FILTER (WHERE ${AGE} > 90), 0)::float AS "أكثر من 90", sum(${DUE})::float AS "الإجمالي"
      FROM "invoices" i JOIN "patients" p ON p.id = i."patientId" WHERE i."status" <> 'void' AND ${DUE} > 0 GROUP BY p.id ORDER BY 7 DESC`,
  },

  totalIncome: {
    group: 'الإيرادات', title: 'إجمالي الدخل', filters: ['dates'],
    sql: (w) => `SELECT source AS "المصدر", count(*)::int AS "عدد الحركات", sum(amount)::float AS "الإجمالي"
      FROM ${REVENUE} x WHERE ${w.between('d')} GROUP BY source`,
  },
  dailyRevenue: {
    group: 'الإيرادات', title: 'الإيرادات اليومية', filters: ['dates'],
    sql: (w) => `SELECT ${txt('d')} AS "التاريخ", COALESCE(sum(amount) FILTER (WHERE source = 'فواتير'), 0)::float AS "فواتير",
        COALESCE(sum(amount) FILTER (WHERE source <> 'فواتير'), 0)::float AS "إيصالات خارجية", sum(amount)::float AS "الإجمالي"
      FROM ${REVENUE} x WHERE ${w.between('d')} GROUP BY d ORDER BY d DESC`,
  },
  clinicRevenue: {
    group: 'الإيرادات', title: 'إيرادات العيادات الخارجية', filters: ['dates'],
    sql: (w) => `SELECT COALESCE(cl."name", CASE v."type" WHEN 'emergency' THEN 'الطوارئ' ELSE 'بدون عيادة' END) AS "العيادة",
        count(DISTINCT c."visitId")::int AS "عدد الزيارات", sum(c."qty" * c."unitPrice")::float AS "قيمة الخدمات المحصلة أو المفوترة"
      FROM "patient_charges" c JOIN "visits" v ON v.id = c."visitId" LEFT JOIN "clinics" cl ON cl.id = v."clinicId"
      WHERE c."kind" = 'outpatient' AND c."status" <> 'cancelled' AND (c."receiptId" IS NOT NULL OR c."invoiceId" IS NOT NULL)
        AND ${w.between(day('c."createdAt"'))}
      GROUP BY 1 ORDER BY 3 DESC`,
  },
  serviceRevenue: {
    group: 'الإيرادات', title: 'الإيراد حسب بند الفاتورة', filters: ['dates'],
    sql: (w) => `SELECT t."description" AS "البند", sum(t."quantity")::int AS "الكمية", sum(t."quantity" * t."unitPrice")::float AS "القيمة"
      FROM "invoice_items" t JOIN "invoices" i ON i.id = t."invoiceId" WHERE i."status" <> 'void' AND ${w.between(day('i."createdAt"'))}
      GROUP BY 1 ORDER BY 3 DESC`,
  },
  voidInvoices: {
    group: 'الإيرادات', title: 'الفواتير الملغاة', filters: ['dates'],
    sql: (w) => `SELECT ${txt(day('i."createdAt"'))} AS "التاريخ", i."number" AS "الفاتورة", ${PATIENT}, i."total"::float AS "الإجمالي"
      FROM "invoices" i JOIN "patients" p ON p.id = i."patientId" WHERE i."status" = 'void' AND ${w.between(day('i."createdAt"'))} ORDER BY i."createdAt" DESC`,
  },
  insurance: {
    group: 'الإيرادات', title: 'مستحقات التأمين والشركات', filters: ['dates'],
    sql: (w) => `SELECT COALESCE("insurerName", 'غير محدد') AS "الجهة", count(*)::int AS "عدد الفواتير", sum("insurerShare")::float AS "المطالبات",
        COALESCE(sum("insurerShare") FILTER (WHERE "insurerCollectedAt" IS NOT NULL), 0)::float AS "المحصل",
        COALESCE(sum("insurerShare") FILTER (WHERE "insurerCollectedAt" IS NULL), 0)::float AS "المتبقي"
      FROM "invoices" WHERE "status" <> 'void' AND "insurerShare" > 0 AND ${w.between(day('"createdAt"'))} GROUP BY 1 ORDER BY 5 DESC`,
  },
  discountNotes: records('الإيرادات', 'إشعارات الخصم', ['discount-notes']),

  journal: {
    group: 'الحسابات العامة', title: 'القيود المحاسبية', filters: ['dates', 'account'],
    sql: (w) => `SELECT ${txt('d')} AS "التاريخ", "ref" AS "المستند", "title" AS "البيان", account AS "الحساب", debit::float AS "مدين", credit::float AS "دائن"
      FROM ${LINES} x WHERE ${w.between('d')} ${w.account('account')} ORDER BY d, created`,
  },
  trialBalance: balances('ميزان المراجعة / أرصدة الحسابات (تفصيلي)', true),
  trialBalanceTotal: balances('ميزان المراجعة / أرصدة الحسابات (إجمالي)', false),
  statement: {
    group: 'الحسابات العامة', title: 'كشف حساب', filters: ['dates', 'account'],
    sql: (w) => `SELECT * FROM (
        SELECT account AS "الحساب", ${txt('d')} AS "التاريخ", "ref" AS "المستند", "title" AS "البيان", debit::float AS "مدين", credit::float AS "دائن",
          (sum(debit - credit) OVER (PARTITION BY account ORDER BY d, created))::float AS "الرصيد"
        FROM ${LINES} x WHERE TRUE ${w.account('account')}
      ) s WHERE ${w.between('s."التاريخ"::date')} ORDER BY 1, 2`,
  },
  incomeExpense: {
    group: 'الحسابات العامة', title: 'ملخص الإيرادات والمصروفات (ليس قائمة دخل محاسبية)', filters: ['dates'],
    sql: (w) => `SELECT kind AS "النوع", item AS "البند", sum(amount)::float AS "المبلغ" FROM (
        SELECT 'إيراد' AS kind, source AS item, amount, d FROM ${REVENUE} r
        UNION ALL SELECT 'مصروف', "category", "amount", "date" FROM "expenses"
      ) x WHERE ${w.between('d')} GROUP BY 1, 2 ORDER BY 1, 3 DESC`,
  },
  budget: {
    group: 'الحسابات العامة', title: 'الميزانية مقابل الفعلي', filters: ['dates'],
    sql: (w) => {
      const from = w.from();
      const to = w.to();
      return `WITH b AS (
          SELECT trim("party") AS item, sum("amount") AS planned FROM "finance_records"
          WHERE "type" = 'budget' AND "status" = 'approved' AND "date" BETWEEN ${from} AND ${to} GROUP BY 1
        ), a AS (
          SELECT item, sum(amount) AS actual FROM (
            SELECT "category" AS item, "amount" AS amount, "date" AS d FROM "expenses"
            UNION ALL SELECT account, debit - credit, d FROM ${LINES} l
          ) x WHERE d BETWEEN ${from} AND ${to} GROUP BY 1
        )
        SELECT b.item AS "البند", b.planned::float AS "المقدر", COALESCE(a.actual, 0)::float AS "الفعلي", (b.planned - COALESCE(a.actual, 0))::float AS "الفرق"
        FROM b LEFT JOIN a ON a.item = b.item ORDER BY 1`;
    },
  },
  expenses: {
    group: 'المصروفات والموردين', title: 'المصروفات', filters: ['dates'],
    sql: (w) => `SELECT ${txt('"date"')} AS "التاريخ", "category" AS "البند", "amount"::float AS "المبلغ", "note" AS "ملاحظة", "byUser" AS "بواسطة"
      FROM "expenses" WHERE ${w.between('"date"')} ORDER BY "date" DESC`,
  },
  suppliers: {
    group: 'المصروفات والموردين', title: 'أرصدة الموردين', filters: [],
    sql: () => `SELECT name AS "المورد", round(invoiced, 2)::float AS "المشتريات", round(paid, 2)::float AS "المدفوع", round(invoiced - paid, 2)::float AS "المتبقي"
      FROM (SELECT s."name" AS name,
          COALESCE((SELECT sum(o."qty" * o."unitCost") FROM "inv_orders" o WHERE o."supplierId" = s.id AND o."status" = 'received'), 0)
          + COALESCE((SELECT sum(l."qty" * l."unitCost") FROM "goods_receipt_lines" l JOIN "goods_receipts" g ON g.id = l."receiptId" AND g."status" = 'approved'
              JOIN "purchase_orders" po ON po.id = g."orderId" WHERE po."supplierId" = s.id), 0) AS invoiced,
          COALESCE((SELECT sum(x."amount") FROM "inv_payments" x WHERE x."supplierId" = s.id), 0) AS paid
        FROM "inv_suppliers" s) t ORDER BY 4 DESC`,
  },
  underPriced: {
    group: 'المصروفات والموردين', title: 'أصناف سعر بيعها أقل من التكلفة', filters: [],
    sql: () => `SELECT "code" AS "الكود", "name" AS "الصنف", "avgCost"::float AS "متوسط التكلفة", "salePrice"::float AS "سعر البيع"
      FROM "inv_items" WHERE "isActive" AND "salePrice" > 0 AND "salePrice" < "avgCost" ORDER BY "name"`,
  },

  assets: {
    group: 'الأصول الثابتة', title: 'الأصول الثابتة والإهلاك (حتى تاريخ)', filters: ['dates'],
    sql: (w) => {
      const to = w.to();
      const at = `LEAST(${to}, current_date)`;
      // نفس معادلة شاشة المالية: قسط ثابت سنوي
      const dep = `round(LEAST(f."amount", f."amount" * COALESCE(f."rate", 0) / 100 * GREATEST(0, ${at} - f."date") / 365.0), 2)`;
      return `SELECT f."title" AS "الأصل", f."party" AS "المجموعة", ${txt('f."date"')} AS "تاريخ الشراء", f."amount"::float AS "التكلفة",
          f."rate"::float AS "نسبة الإهلاك %", ${dep}::float AS "مجمع الإهلاك", (f."amount" - ${dep})::float AS "القيمة الدفترية"
        FROM "finance_records" f WHERE f."type" = 'assets' AND f."status" = 'approved' AND f."date" <= ${to} ORDER BY f."date"`;
    },
  },
  depreciation: {
    group: 'الأصول الثابتة', title: 'إهلاك الأصول خلال فترة', filters: ['dates'],
    sql: (w) => {
      const from = w.from();
      const to = `LEAST(${w.to()}, current_date)`;
      const upTo = (d: string) => `LEAST(f."amount", f."amount" * COALESCE(f."rate", 0) / 100 * GREATEST(0, ${d} - f."date") / 365.0)`;
      return `SELECT f."title" AS "الأصل", f."party" AS "المجموعة", f."amount"::float AS "التكلفة",
          round(${upTo(to)} - ${upTo(`GREATEST(${from} - 1, f."date")`)}, 2)::float AS "إهلاك الفترة"
        FROM "finance_records" f WHERE f."type" = 'assets' AND f."status" = 'approved' AND f."date" <= ${to} ORDER BY 1`;
    },
  },
  assetMoves: records('الأصول الثابتة', 'العمليات على الأصول الثابتة', ['asset-moves']),
};
