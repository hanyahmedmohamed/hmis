// إضافة مباشرة من غير أمر شراء في إذن الإضافة. شغّله من فولدر المشروع:  node apply-voucher-direct.cjs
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
const API = 'api/src/inventory/goods-voucher.controller.ts';
const PO = 'api/src/inventory/purchase-orders.controller.ts';
const PAGE = 'web/src/pages/GoodsVoucher.tsx';
const MIG = 'api/src/migrations/1805100000000-DirectReceipt.ts';

// ---------- السيرفر ----------
edit(API, `  @IsUUID() orderLineId: string;`, `  @IsOptional() @IsUUID() orderLineId?: string;
  @IsOptional() @IsUUID() itemId?: string;`);
edit(API, `  @IsUUID() orderId: string;`, `  @IsOptional() @IsUUID() orderId?: string;
  @IsOptional() @IsUUID() supplierId?: string;`);
edit(API, `    const [orders, vouchers, me, tiers, stores] = await Promise.all([`, `    const [suppliers, items] = await Promise.all([
      this.db.query('SELECT "id", "name" FROM "inv_suppliers" WHERE "isActive" ORDER BY "name"'),
      this.db.query(\`SELECT "id", "name" AS "item", "unit", "bigUnit", "conversionFactor" AS "factor", "hasExpiry",
        ("drugId" IS NOT NULL OR COALESCE("itemType", '') = 'drug') AS "isDrug" FROM "inv_items" WHERE "isActive" ORDER BY "name"\`),
    ]);
    const [orders, vouchers, me, tiers, stores] = await Promise.all([`);
edit(API, `return { orders, vouchers, tiers, stores, receiver`, `return { suppliers, items, orders, vouchers, tiers, stores, receiver`);
edit(API, `      const [o] = await m.query('SELECT * FROM "purchase_orders" WHERE "id" = $1 FOR UPDATE', [d.orderId]);
`, `      // إضافة مباشرة: بنعمل أمر توريد داخلي من غير طلب شراء، عشان الاعتماد وحساب المورد يفضلوا زي ما هم
      let orderId = d.orderId;
      if (!orderId) {
        if (!d.supplierId) throw new BadRequestException('اختار المورد');
        await this.stock.assertAccess(req.user, d.storeId, 'receive', m);
        const [made] = await m.query('INSERT INTO "purchase_orders" ("supplierId", "storeId", "createdBy") VALUES ($1, $2, $3) RETURNING "id"', [d.supplierId, d.storeId, req.user.email]);
        orderId = made.id as string;
        for (const l of d.lines) {
          const [item] = await m.query('SELECT "conversionFactor" FROM "inv_items" WHERE "id" = $1 AND "isActive"', [l.itemId ?? null]);
          if (!item) throw new BadRequestException('اختار الصنف');
          const factor = l.unit === 'big' ? Number(item.conversionFactor) : 1;
          const unitCost = (l.costType === 'total' ? l.unitCost / l.qty : l.unitCost) / factor;
          const [line] = await m.query('INSERT INTO "purchase_order_lines" ("orderId", "itemId", "qty", "unitPrice") VALUES ($1, $2, $3, $4) RETURNING "id"', [orderId, l.itemId, l.qty * factor, unitCost.toFixed(2)]);
          l.orderLineId = line.id;
        }
      }
      const [o] = await m.query('SELECT * FROM "purchase_orders" WHERE "id" = $1 FOR UPDATE', [orderId]);
`);
// لو الحسابات رفضت إضافة مباشرة، الأمر الداخلي يتقفل
edit(PO, `      await this.refresh(m, g.orderId);
`, `      await this.refresh(m, g.orderId);
      await m.query(\`UPDATE "purchase_orders" SET "status" = 'closed' WHERE "id" = $1 AND "requestId" IS NULL\`, [g.orderId]);
`);

// ---------- الشاشة ----------
edit(PAGE, `  const [orderId, setOrderId] = useState('');
`, `  const [orderId, setOrderId] = useState('');
  const [direct, setDirect] = useState(false);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [items, setItems] = useState<PoLine[]>([]);
`);
edit(PAGE, `setStores(r.data.stores);
`, `setStores(r.data.stores);
    setSuppliers(r.data.suppliers); setItems(r.data.items);
`);
edit(PAGE, `const lines = orders.find((o) => o.id === orderId)?.lines ?? [];`, `const lines = direct ? items : orders.find((o) => o.id === orderId)?.lines ?? [];
  const supplierList: [string, string][] = direct ? suppliers.map((s) => [s.id, s.name]) : unique('supplierId', 'supplier', orders);
  const ready = direct || !!orderId;`);
edit(PAGE, `        ...head, orderId, storeId,`, `        ...head, storeId, ...(direct ? { supplierId } : { orderId }),`);
edit(PAGE, `          orderLineId: x.orderLineId, unit: x.unit,`, `          ...(direct ? { itemId: x.orderLineId } : { orderLineId: x.orderLineId }), unit: x.unit,`);
edit(PAGE, `{unique('supplierId', 'supplier', orders).map(`, `{supplierList.map(`);
edit(PAGE, `{field('Based on *', <select defaultValue="po"><option value="po">أمر شراء</option>`, `{field('Based on *', <select value={direct ? 'direct' : 'po'} onChange={(e) => { setDirect(e.target.value === 'direct'); setSupplierId(''); setOrderId(''); setRows([blank()]); }}><option value="po">أمر شراء</option><option value="direct">إضافة مباشرة (من غير أمر شراء)</option>`);
edit(PAGE, `{field('Based on No. *', <select`, `{!direct && field('Based on No. *', <select`);
edit(PAGE, `{x.item} (متبقي {x.left} {x.unit})`, `{x.item}{direct ? '' : \` (متبقي \${x.left} \${x.unit})\`}`);
edit(PAGE, `unitCost: l ? String(Number(l.price) * (unit === 'big' ? l.factor : 1)) : r.unitCost`, `unitCost: l?.price ? String(Number(l.price) * (unit === 'big' ? l.factor : 1)) : r.unitCost`);
edit(PAGE, `disabled={!orderId} onClick`, `disabled={!ready} onClick`);
edit(PAGE, `disabled={busy || !orderId}`, `disabled={busy || !ready}`);

files[MIG] = `import { MigrationInterface, QueryRunner } from 'typeorm';

// الإضافة المباشرة ملهاش طلب شراء
export class DirectReceipt1805100000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "purchase_orders" ALTER COLUMN "requestId" DROP NOT NULL');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "purchase_orders" ALTER COLUMN "requestId" SET NOT NULL');
  }
}
`;
eol[MIG] = '\n';

// الكتابة بس بعد ما كل التعديلات تنجح
for (const [p, text] of Object.entries(files)) {
  if (p !== MIG) fs.copyFileSync(p, p + '.bak-direct');
  fs.writeFileSync(p, text.replace(/\n/g, eol[p]));
  console.log('OK', p);
}
console.log('تم. دلوقتي:  cd api ; npm run migration:run');
