// رصيد افتتاحي من شاشة إذن الإضافة (بعد apply-voucher-direct.cjs). شغّله من فولدر المشروع:  node apply-opening-balance.cjs
const fs = require('fs');
const files = {};
const eol = {};
function edit(path, find, replace) {
  if (!(path in files)) {
    const raw = fs.readFileSync(path, 'utf8');
    eol[path] = raw.includes('\r\n') ? '\r\n' : '\n';
    files[path] = raw.replace(/\r\n/g, '\n');
  }
  if (files[path].split(find).length !== 2) throw new Error(`مش لاقي المكان المطلوب في ${path} (شغّلت apply-voucher-direct.cjs الأول؟):\n${find}`);
  files[path] = files[path].replace(find, () => replace);
}
const API = 'api/src/inventory/goods-voucher.controller.ts';
const PAGE = 'web/src/pages/GoodsVoucher.tsx';
const NEW = 'web/src/pages/OpeningBalance.tsx';

edit(API, `return { suppliers, items,`, `return { suppliers, items,`);
edit(API, `import { BadRequestException, `, `import { BadRequestException, ForbiddenException, `);
edit(API, `type U = { user`, `export class OpeningLineDto {
  @IsUUID() itemId: string;
  @IsInt() @Min(1, { message: 'الكمية مطلوبة' }) qty: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitCost: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) salePrice?: number;
  @IsOptional() @Matches(DATE) expiryDate?: string;
}
export class OpeningDto {
  @IsUUID('all', { message: 'اختار المخزن' }) storeId: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => OpeningLineDto) lines: OpeningLineDto[];
}
type U = { user`);
edit(API, `  @Post()
  async create(`, `  // رصيد افتتاحي: بيدخل المخزن على طول، من غير مورد ولا اعتماد حسابات، عشان كده للأدمن بس
  @Post('opening')
  async opening(@Body() d: OpeningDto, @Req() req: U) {
    if (req.user.role !== 'admin') throw new ForbiddenException('الرصيد الافتتاحي للأدمن بس');
    const today = new Date().toISOString().slice(0, 10);
    await this.db.transaction(async (m) => {
      await this.stock.assertAccess(req.user, d.storeId, 'receive', m);
      for (const l of d.lines) {
        const [i] = await m.query(\`SELECT "name", "drugId", ("drugId" IS NOT NULL OR COALESCE("itemType", '') = 'drug') AS "isDrug" FROM "inv_items" WHERE "id" = $1 AND "isActive"\`, [l.itemId]);
        if (!i) throw new BadRequestException('اختار الصنف');
        if (l.expiryDate && l.expiryDate <= today) throw new BadRequestException(\`"\${i.name}": تاريخ الصلاحية لازم يكون في المستقبل\`);
        let price = l.salePrice;
        if (i.isDrug) {
          if (!price) throw new BadRequestException(\`"\${i.name}": سعر البيع مطلوب للدواء\`);
        } else {
          const [t] = await m.query(\`SELECT round(CASE WHEN "kind" = 'markup' THEN $1::numeric * (1 + "pct" / 100) ELSE $1::numeric * "pct" / 100 END, 2) AS "price"
            FROM "pricing_tiers" WHERE "fromCost" <= $1::numeric AND ("toCost" IS NULL OR $1::numeric < "toCost") ORDER BY "fromCost" DESC LIMIT 1\`, [l.unitCost]);
          if (!t || !Number(t.price)) throw new BadRequestException(\`"\${i.name}": مفيش شريحة تسعير للتكلفة \${l.unitCost}\`);
          price = Number(t.price);
        }
        await this.stock.move(m, { storeId: d.storeId, itemId: l.itemId, qty: l.qty, type: 'receipt', unitCost: l.unitCost, expiryDate: l.expiryDate ?? null, refType: 'opening', note: 'رصيد افتتاحي', byUser: req.user.email });
        await m.query('UPDATE "inv_items" SET "salePrice" = $2 WHERE "id" = $1', [l.itemId, price]);
        if (i.drugId) await m.query('UPDATE "drugs" SET "salePrice" = $2 WHERE "id" = $1', [i.drugId, price]);
      }
    });
    return { ok: true, count: d.lines.length };
  }

  @Post()
  async create(`);

edit(PAGE, `import { api } from '../api';
`, `import { api } from '../api';
import { useAuth } from '../AuthContext';
import OpeningBalance from './OpeningBalance';
`);
edit(PAGE, `export default function GoodsVoucher() {
`, `export default function GoodsVoucher() {
  const { user } = useAuth();
  const [opening, setOpening] = useState(false);
`);
edit(PAGE, `      <form onSubmit={save}>`, `      {user?.role === 'admin' && (
        <p>
          <button type="button" disabled={!opening} onClick={() => setOpening(false)}>إذن إضافة</button>{' '}
          <button type="button" disabled={opening} onClick={() => setOpening(true)}>رصيد افتتاحي</button>
        </p>
      )}
      {opening ? <OpeningBalance /> : <form onSubmit={save}>`);
edit(PAGE, `      </form>

      <h3>آخر الأذونات</h3>`, `      </form>}

      <h3>آخر الأذونات</h3>`);

files[NEW] = `import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from '../api';

interface Item { id: string; item: string; unit: string; hasExpiry: boolean; isDrug: boolean }
interface Row { key: number; itemId: string; qty: string; unitCost: string; salePrice: string; expiryDate: string }
const blank = (): Row => ({ key: Date.now() + Math.random(), itemId: '', qty: '', unitCost: '', salePrice: '', expiryDate: '' });
const errMsg = (e: unknown) => {
  const m = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function OpeningBalance() {
  const [items, setItems] = useState<Item[]>([]);
  const [stores, setStores] = useState<{ id: string; name: string }[]>([]);
  const [storeId, setStoreId] = useState('');
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get('/goods-vouchers/options').then((r) => { setItems(r.data.items); setStores(r.data.stores); }).catch((e) => setMsg(errMsg(e)));
  }, []);
  const change = (key: number, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!window.confirm('الرصيد هيدخل المخزن على طول. تكمل؟')) return;
    setBusy(true); setMsg('');
    try {
      const r = await api.post('/goods-vouchers/opening', {
        storeId,
        lines: rows.map((x) => ({
          itemId: x.itemId, qty: Number(x.qty), unitCost: Number(x.unitCost),
          salePrice: x.salePrice ? Number(x.salePrice) : undefined, expiryDate: x.expiryDate || undefined,
        })),
      });
      setMsg(\`اتضاف رصيد افتتاحي لـ \${r.data.count} سطر\`);
      setRows([blank()]);
    } catch (err) { setMsg(errMsg(err)); }
    setBusy(false);
  }

  return (
    <form onSubmit={save}>
      <h3>رصيد افتتاحي (بالوحدة الصغرى)</h3>
      <p style={{ color: '#2563eb' }}>{msg}</p>
      <select required value={storeId} onChange={(e) => setStoreId(e.target.value)}>
        <option value="">المخزن</option>
        {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      {rows.map((r) => {
        const item = items.find((i) => i.id === r.itemId);
        return (
          <div key={r.key} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
            <select required value={r.itemId} onChange={(e) => change(r.key, { itemId: e.target.value, salePrice: '' })}>
              <option value="">الصنف</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.item} ({i.unit})</option>)}
            </select>
            <input type="number" min={1} step={1} required placeholder="الكمية" value={r.qty} onChange={(e) => change(r.key, { qty: e.target.value })} />
            <input type="number" min={0} step="0.01" required placeholder="تكلفة الوحدة" value={r.unitCost} onChange={(e) => change(r.key, { unitCost: e.target.value })} />
            {item?.isDrug
              ? <input type="number" min={0.01} step="0.01" required placeholder="سعر البيع" value={r.salePrice} onChange={(e) => change(r.key, { salePrice: e.target.value })} />
              : <span>{item ? 'السعر من الشرائح' : ''}</span>}
            <label>الصلاحية <input type="date" required={item?.hasExpiry} value={r.expiryDate} onChange={(e) => change(r.key, { expiryDate: e.target.value })} /></label>
            {rows.length > 1 && <button type="button" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>حذف</button>}
          </div>
        );
      })}
      <p>
        <button type="button" onClick={() => setRows([...rows, blank()])}>إضافة صنف</button>{' '}
        <button disabled={busy}>حفظ الرصيد الافتتاحي</button>
      </p>
    </form>
  );
}
`;
eol[NEW] = '\n';

// الكتابة بس بعد ما كل التعديلات تنجح
for (const [p, text] of Object.entries(files)) {
  if (p !== NEW) fs.copyFileSync(p, p + '.bak-opening');
  fs.writeFileSync(p, text.replace(/\n/g, eol[p]));
  console.log('OK', p);
}
console.log('تم. اقفل الـ api والـ web وشغلهم تاني');
