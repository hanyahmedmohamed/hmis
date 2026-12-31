import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from '../api';

interface Item { id: string; item: string; unit: string; hasExpiry: boolean; isDrug: boolean }
interface Row { key: number; itemId: string; qty: string; unitCost: string; salePrice: string; expiryDate: string }
interface Tier { fromCost: string; toCost: string | null; pct: string; kind: 'markup' | 'percent' }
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
  const [tiers, setTiers] = useState<Tier[]>([]);

  useEffect(() => {
    api.get('/goods-vouchers/options').then((r) => { setItems(r.data.items); setStores(r.data.stores); setTiers(r.data.tiers); }).catch((e) => setMsg(errMsg(e)));
  }, []);
  const change = (key: number, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  // سعر المستلزم من الشريحة، للعرض بس (السيرفر بيحسبه وقت الحفظ)
  const tierPrice = (unitCost: string) => {
    if (!unitCost) return '';
    const cost = Number(unitCost);
    const t = [...tiers].reverse().find((x) => cost >= Number(x.fromCost) && (x.toCost === null || cost < Number(x.toCost)));
    if (!t) return 'مفيش شريحة';
    return (t.kind === 'markup' ? cost * (1 + Number(t.pct) / 100) : (cost * Number(t.pct)) / 100).toFixed(2);
  };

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
      setMsg(`اتضاف رصيد افتتاحي لـ ${r.data.count} سطر`);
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
              : item && <label>سعر البيع <input readOnly value={tierPrice(r.unitCost)} placeholder="من الشرائح" /></label>}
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
