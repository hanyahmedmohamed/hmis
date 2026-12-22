import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Tier { fromCost: string; toCost: string; pct: string; kind: 'markup' | 'percent' }

const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function PricingTiers() {
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [test, setTest] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.get('/pricing-tiers').then((r) =>
      setTiers((r.data as { fromCost: string; toCost: string | null; pct: string; kind: 'markup' | 'percent' }[]).map((t) => ({ fromCost: t.fromCost, toCost: t.toCost ?? '', pct: t.pct, kind: t.kind }))),
    ).catch((e) => setMsg(errMsg(e)));
  }, []);

  const set = (i: number, p: Partial<Tier>) => setTiers((ts) => ts.map((t, idx) => (idx === i ? { ...t, ...p } : t)));

  async function save() {
    try {
      await api.put('/pricing-tiers', {
        tiers: tiers.map((t) => ({ fromCost: Number(t.fromCost), toCost: t.toCost === '' ? null : Number(t.toCost), pct: Number(t.pct), kind: t.kind })),
      });
      setMsg('تم حفظ الشرائح');
    } catch (err) { setMsg(errMsg(err)); }
  }

  const cost = Number(test);
  const hit = test !== '' ? tiers.find((t) => cost >= Number(t.fromCost) && (t.toCost === '' || cost < Number(t.toCost))) : undefined;
  const price = hit ? (hit.kind === 'markup' ? cost * (1 + Number(hit.pct) / 100) : (cost * Number(hit.pct)) / 100) : null;

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>شرائح تسعير المستلزمات</h1>
        <Link to="/">الرئيسية</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>
      <p>سعر البيع بيتحسب من تكلفة الصنف في الفاتورة. سيب "إلى" فاضي في آخر شريحة (من غير حد أعلى).</p>
      <table style={{ textAlign: 'right' }}>
        <thead><tr><th>من تكلفة</th><th>إلى (أقل من)</th><th>النسبة %</th><th>المعادلة</th><th></th></tr></thead>
        <tbody>
          {tiers.map((t, i) => (
            <tr key={i}>
              <td><input type="number" min={0} step="0.01" value={t.fromCost} onChange={(e) => set(i, { fromCost: e.target.value })} /></td>
              <td><input type="number" min={0} step="0.01" value={t.toCost} onChange={(e) => set(i, { toCost: e.target.value })} /></td>
              <td><input type="number" min={0} step="0.01" value={t.pct} onChange={(e) => set(i, { pct: e.target.value })} /></td>
              <td>
                <select value={t.kind} onChange={(e) => set(i, { kind: e.target.value as Tier['kind'] })}>
                  <option value="markup">التكلفة + النسبة</option>
                  <option value="percent">النسبة من التكلفة</option>
                </select>
              </td>
              <td><button type="button" onClick={() => setTiers((ts) => ts.filter((_, idx) => idx !== i))}>حذف</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" onClick={() => setTiers((ts) => [...ts, { fromCost: '', toCost: '', pct: '', kind: 'markup' }])}>+ شريحة</button>{' '}
      <button type="button" onClick={save}>حفظ الشرائح</button>

      <h3>جرّب</h3>
      <input type="number" min={0} step="0.01" placeholder="تكلفة" value={test} onChange={(e) => setTest(e.target.value)} />{' '}
      {test !== '' && (price !== null ? <b>سعر البيع: {price.toFixed(2)}</b> : <span>مفيش شريحة مناسبة</span>)}
    </div>
  );
}