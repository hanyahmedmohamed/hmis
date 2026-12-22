import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Store { id: string; name: string; isMain: boolean; actions?: string[] }
interface StockRow { itemId: string; code: string | null; name: string; unit: string; batchNumber: string; expiryDate: string | null; qty: number }
interface Transfer {
  id: string; fromStoreId: string; toStoreId: string; fromStore: string; toStore: string;
  status: string; createdBy: string; createdAt: string;
  lines: { item: string; qty: number; batch: string }[] | null;
}
interface Line { itemId: string; qty: number }

const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function Stores() {
  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState('');
  const [stock, setStock] = useState<StockRow[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [toStoreId, setToStoreId] = useState('');
  const [lines, setLines] = useState<Line[]>([{ itemId: '', qty: 1 }]);
  const [msg, setMsg] = useState('');

  const loadStores = () =>
    api.get('/stores').then((r) => {
      setStores(r.data);
      if (!storeId && r.data.length) setStoreId(r.data[0].id);
    }).catch(() => setMsg('تعذّر تحميل المخازن'));

  const loadTransfers = () => api.get('/transfers').then((r) => setTransfers(r.data)).catch(() => setMsg('تعذّر تحميل التحويلات'));

  const loadStock = (id: string) =>
    api.get(`/stores/${id}/stock`).then((r) => setStock(r.data)).catch((e) => { setStock([]); setMsg(errMsg(e)); });

  useEffect(() => { loadStores(); loadTransfers(); }, []);
  useEffect(() => { if (storeId) loadStock(storeId); }, [storeId]);

  // الأصناف المتاحة للتحويل: مجموع كل الدفعات لكل صنف
  const items = useMemo(() => {
    const m = new Map<string, { id: string; name: string; unit: string; qty: number }>();
    for (const r of stock) {
      const cur = m.get(r.itemId);
      if (cur) cur.qty += r.qty;
      else m.set(r.itemId, { id: r.itemId, name: r.name, unit: r.unit, qty: r.qty });
    }
    return [...m.values()];
  }, [stock]);

  async function addStore(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get('name') ?? '').trim();
    try {
      await api.post('/stores', { name });
      form.reset();
      setMsg('تم إضافة المخزن');
      loadStores();
    } catch (err) { setMsg(errMsg(err)); }
  }

  async function sendTransfer(e: FormEvent) {
    e.preventDefault();
    const clean = lines.filter((l) => l.itemId && l.qty > 0);
    if (!toStoreId) return setMsg('اختار المخزن المستلم');
    if (!clean.length) return setMsg('ضيف صنف واحد على الأقل');
    try {
      await api.post('/transfers', { fromStoreId: storeId, toStoreId, lines: clean });
      setMsg('تم الإرسال، التحويل في الطريق');
      setLines([{ itemId: '', qty: 1 }]);
      loadStock(storeId);
      loadTransfers();
    } catch (err) { setMsg(errMsg(err)); }
  }

  async function receive(id: string) {
    try {
      await api.patch(`/transfers/${id}/receive`);
      setMsg('تم الاستلام');
      loadTransfers();
      if (storeId) loadStock(storeId);
    } catch (err) { setMsg(errMsg(err)); }
  }

  const setLine = (i: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  const myIds = new Set(stores.map((s) => s.id));

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>المخازن والتحويلات</h1>
        <Link to="/">الرئيسية</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      <h3>إضافة مخزن (للأدمن)</h3>
      <form onSubmit={addStore}>
        <input name="name" placeholder="اسم المخزن" required />
        <button>إضافة</button>
      </form>

      <h3>أرصدة المخزن</h3>
      <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
        {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <table style={{ width: '100%', textAlign: 'right', marginTop: 8 }}>
        <thead><tr><th>الصنف</th><th>الكود</th><th>الدفعة</th><th>الصلاحية</th><th>الرصيد</th><th>الوحدة</th></tr></thead>
        <tbody>
          {stock.map((r, i) => (
            <tr key={i}>
              <td>{r.name}</td><td>{r.code ?? ''}</td><td>{r.batchNumber}</td>
              <td>{r.expiryDate ? r.expiryDate.slice(0, 10) : ''}</td><td>{r.qty}</td><td>{r.unit}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>تحويل من هذا المخزن</h3>
      <form onSubmit={sendTransfer}>
        <select value={toStoreId} onChange={(e) => setToStoreId(e.target.value)}>
          <option value="">المخزن المستلم</option>
          {stores.filter((s) => s.id !== storeId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {lines.map((l, i) => (
          <div key={i} style={{ marginTop: 6 }}>
            <select value={l.itemId} onChange={(e) => setLine(i, { itemId: e.target.value })}>
              <option value="">الصنف</option>
              {items.map((it) => <option key={it.id} value={it.id}>{it.name} (متاح {it.qty})</option>)}
            </select>
            <input type="number" min={1} value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} />
            {lines.length > 1 && <button type="button" onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))}>حذف</button>}
          </div>
        ))}
        <button type="button" style={{ marginTop: 6 }} onClick={() => setLines((ls) => [...ls, { itemId: '', qty: 1 }])}>+ صنف</button>
        <button style={{ marginTop: 6 }}>إرسال التحويل</button>
      </form>

      <h3>التحويلات</h3>
      <table style={{ width: '100%', textAlign: 'right' }}>
        <thead><tr><th>التاريخ</th><th>من</th><th>إلى</th><th>الأصناف</th><th>الحالة</th><th></th></tr></thead>
        <tbody>
          {transfers.map((t) => (
            <tr key={t.id}>
              <td>{new Date(t.createdAt).toLocaleDateString('ar-EG')}</td>
              <td>{t.fromStore}</td><td>{t.toStore}</td>
              <td>{(t.lines ?? []).map((l) => `${l.item} × ${l.qty}`).join('، ')}</td>
              <td>{t.status === 'sent' ? 'في الطريق' : 'تم الاستلام'}</td>
              <td>{t.status === 'sent' && myIds.has(t.toStoreId) && <button onClick={() => receive(t.id)}>استلام</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}