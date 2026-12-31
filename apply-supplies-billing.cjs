// شغّله من فولدر المشروع:  node apply-supplies-billing.cjs
const fs = require('fs');
const files = {};
const eol = {};
function edit(path, find, replace) {
  if (!(path in files)) {
    const raw = fs.readFileSync(path, 'utf8');
    eol[path] = raw.includes('\r\n') ? '\r\n' : '\n';
    files[path] = raw.replace(/\r\n/g, '\n');
  }
  if (files[path].split(find).length !== 2) throw new Error(`مش لاقي المكان المطلوب في ${path}:\n${find}`);
  files[path] = files[path].replace(find, () => replace);
}

const CTRL = 'api/src/inventory/charges.controller.ts';
const UNBILLED = 'api/src/billing/unbilled.ts';
const PAGE = 'web/src/pages/Charges.tsx';
const MIG = 'api/src/migrations/1805000000000-PriceUnpricedItems.ts';

// 1) API: المنصرف للزيارة أو الدخول
edit(CTRL, `  @Post()
  @Roles(...STAFF)
  add(`, `  // الأدوية والمستلزمات المنصرفة (من الأوردرات والعهد والروشتات) عشان تبان في حساب المريض
  @Get('supplies')
  @Roles(...STAFF)
  supplies(@Query('refId', new ParseUUIDPipe()) refId: string) {
    return this.db.query(
      \`SELECT x."id", x."category", x."name", x."qty", COALESCE(x."price", 0) AS "unitPrice", x."invoiced" FROM (
         SELECT l."id", CASE WHEN i."drugId" IS NULL THEN 'مستلزمات' ELSE 'أدوية' END AS "category", i."name",
                l."dispensedQty" - l."returnedQty" AS "qty", COALESCE(l."unitPrice", i."salePrice") AS "price",
                (l."invoicedQty" >= l."dispensedQty" - l."returnedQty") AS "invoiced", o."createdAt" AS "at"
         FROM "patient_order_lines" l JOIN "patient_orders" o ON o."id" = l."orderId" JOIN "inv_items" i ON i."id" = l."itemId"
         WHERE (o."visitId" = $1 OR o."admissionId" = $1) AND l."dispensedQty" - l."returnedQty" > 0
         UNION ALL
         SELECT s."id", CASE WHEN i."drugId" IS NULL THEN 'مستلزمات' ELSE 'أدوية' END, i."name", s."qty",
                COALESCE(s."unitPrice", i."salePrice"), s."invoiceId" IS NOT NULL, s."createdAt"
         FROM "custody_settlements" s JOIN "custody_lines" l ON l."id" = s."lineId" JOIN "inv_items" i ON i."id" = l."itemId"
         WHERE (s."visitId" = $1 OR s."admissionId" = $1) AND s."type" = 'consume' AND s."status" = 'done'
         UNION ALL
         SELECT it."id", 'أدوية', d."name", it."quantity", COALESCE(it."unitPrice", d."salePrice"), p."invoiceId" IS NOT NULL, p."createdAt"
         FROM "prescriptions" p JOIN "prescription_items" it ON it."prescriptionId" = p."id" JOIN "drugs" d ON d."id" = it."drugId"
         WHERE p."visitId" = $1 AND p."status" = 'dispensed'
       ) x ORDER BY x."at", x."name"\`,
      [refId],
    );
  }

  @Post()
  @Roles(...STAFF)
  add(`);

// 2) منع إصدار فاتورة فيها صنف سعره صفر
edit(UNBILLED, `import { EntityManager } from 'typeorm';`, `import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';`);
edit(UNBILLED, `    async markBilled(invoiceId: string) {
`, `    async markBilled(invoiceId: string) {
      // صنف من غير سعر بيع مينفعش ينزل في الفاتورة بصفر (الخطأ هنا بيلغي الفاتورة كلها)
      const free = [...supplies, ...custody, ...rx].filter((r) => !Number(r.price)).map((r) => r.description);
      if (free.length) throw new BadRequestException(\`أصناف من غير سعر بيع، سعّرها الأول: \${[...new Set(free)].join('، ')}\`);
`);

// 3) الشاشة
edit(PAGE, `const STATUS: Record<string, string>`, `interface Supply { id: string; category: string; name: string; qty: number; unitPrice: string; invoiced: boolean }

const STATUS: Record<string, string>`);
edit(PAGE, `  const [sel, setSel] = useState<string[]>([]);
`, `  const [sel, setSel] = useState<string[]>([]);
  const [supplies, setSupplies] = useState<Supply[]>([]);
`);
edit(PAGE, `  useEffect(() => { setSel([]); loadCharges(); }, [refId]);
`, `  useEffect(() => { setSel([]); loadCharges(); }, [refId]);
  useEffect(() => {
    setSupplies([]);
    if (!refId) return;
    let current = true;
    api.get('/charges/supplies', { params: { refId } })
      .then((r) => { if (current) setSupplies(r.data); })
      .catch((e) => setMsg(errMsg(e)));
    return () => { current = false; };
  }, [refId, charges]);
`);
edit(PAGE, `    if (!refId || !charges.length) return;`, `    if (!refId || (!charges.length && !supplies.length)) return;`);
edit(PAGE, `  }, [charges]);

  const shareOf`, `  }, [charges, supplies]);

  const suppliesTotal = supplies.reduce((s, x) => s + x.qty * Math.round(Number(x.unitPrice) * 100), 0) / 100;

  const shareOf`);
edit(PAGE, `          <p>إجمالي البنود: <b>{money(sum(live))}</b></p>
`, `          <p>إجمالي البنود: <b>{money(sum(live))}</b></p>

          <h3>الأدوية والمستلزمات المنصرفة</h3>
          {supplies.length === 0 ? <p style={{ color: '#6b7280' }}>مفيش حاجة اتصرفت.</p> : (
            <table style={{ width: '100%' }}>
              <thead><tr><th>الصنف</th><th>القسم</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th><th>الحساب</th></tr></thead>
              <tbody>
                {supplies.map((x) => (
                  <tr key={x.id}>
                    <td>{x.name}</td><td>{x.category}</td><td>{x.qty}</td>
                    <td style={Number(x.unitPrice) ? undefined : { color: '#dc2626' }}>{Number(x.unitPrice) ? money(Number(x.unitPrice)) : 'من غير سعر'}</td>
                    <td>{money(x.qty * Number(x.unitPrice))}</td>
                    <td>{x.invoiced ? 'في فاتورة' : 'لسه'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p>إجمالي المنصرف: <b>{money(suppliesTotal)}</b> — الإجمالي كله: <b>{money(sum(live) + suppliesTotal)}</b></p>
          {kind === 'inpatient' && supplies.length > 0 && <p style={{ color: '#6b7280' }}>في مرضى العمليات، المنصرف داخل سعر العملية لحد الحد المسموح، والزيادة بس بتتحسب.</p>}
`);

// 4) تسعير الأصناف اللي سعرها صفر
files[MIG] = `import { MigrationInterface, QueryRunner } from 'typeorm';

// الأصناف اللي سعر بيعها صفر: الدوا ياخد سعر جدول الأدوية، والمستلزم من الشرائح على متوسط التكلفة
export class PriceUnpricedItems1805000000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('UPDATE "inv_items" i SET "salePrice" = d."salePrice" FROM "drugs" d WHERE d."id" = i."drugId" AND i."salePrice" = 0 AND d."salePrice" > 0');
    await q.query(\`UPDATE "inv_items" i SET "salePrice" = (
        SELECT round(CASE WHEN t."kind" = 'markup' THEN i."avgCost" * (1 + t."pct" / 100) ELSE i."avgCost" * t."pct" / 100 END, 2)
        FROM "pricing_tiers" t WHERE t."fromCost" <= i."avgCost" AND (t."toCost" IS NULL OR i."avgCost" < t."toCost")
        ORDER BY t."fromCost" DESC LIMIT 1)
      WHERE i."salePrice" = 0 AND i."drugId" IS NULL AND COALESCE(i."itemType", '') <> 'drug' AND i."avgCost" > 0
        AND EXISTS (SELECT 1 FROM "pricing_tiers" t WHERE t."fromCost" <= i."avgCost" AND (t."toCost" IS NULL OR i."avgCost" < t."toCost"))\`);
  }
  async down(): Promise<void> {
    // تصحيح بيانات، مفيش رجوع
  }
}
`;
eol[MIG] = '\n';

// الكتابة بس بعد ما كل التعديلات تنجح
for (const [p, text] of Object.entries(files)) {
  if (p !== MIG) fs.copyFileSync(p, p + '.bak-supplies');
  fs.writeFileSync(p, text.replace(/\n/g, eol[p]));
  console.log('OK', p);
}
console.log('تم. دلوقتي:  cd api ; npm run migration:run');
