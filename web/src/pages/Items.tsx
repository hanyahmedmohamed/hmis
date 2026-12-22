import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Item { id: string; code: string | null; name: string; unit: string; minQty: number; qty: number; avgCost: string; category: string | null }
interface Cat { id: string; name: string }
interface Store { id: string; name: string }

const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};
const clean = (f: FormData) => {
  const o: Record<string, string | number> = {};
  f.forEach((v, k) => { if (v !== '') o[k] = ['minQty', 'qty', 'unitCost'].includes(k) ? Number(v) : String(v); });
  return o;
};

export default function Items() {
  const [items, setItems] = useState<Item[]>([]);
  const [cats, setCats] = useState<Cat[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [msg, setMsg] = useState('');

  const load = () => {
    api.get('/items').then((r) => setItems(r.data)).catch((e) => setMsg(errMsg(e)));
    api.get('/items/categories').then((r) => setCats(r.data)).catch(() => undefined);
    api.get('/stores').then((r) => setStores(r.data)).catch(() => undefined);
  };
  useEffect(() => { load(); }, []);

  async function send(e: FormEvent<HTMLFormElement>, url: string) {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      await api.post(url, clean(new FormData(form)));
      form.reset();
      setMsg('تم الحفظ');
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>الأصناف</h1>
        <Link to="/">الرئيسية</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      <h3>تصنيف جديد</h3>
      <form onSubmit={(e) => send(e, '/items/categories')}>
        <input name="name" placeholder="اسم التصنيف" required />
        <button>إضافة</button>
      </form>

      <h3>صنف جديد</h3>
      <form onSubmit={(e) => send(e, '/items')}>
        <input name="code" placeholder="الكود" />
        <input name="name" placeholder="اسم الصنف" required />
        <input name="unit" placeholder="الوحدة" required />
        <input name="minQty" type="number" min={0} placeholder="حد الطلب" required />
        <select name="categoryId"><option value="">التصنيف</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <button>إضافة</button>
      </form>

      <h3>إضافة رصيد لمخزن</h3>
      <form onSubmit={(e) => send(e, '/items/add-stock')}>
        <select name="storeId" required><option value="">المخزن</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select name="itemId" required><option value="">الصنف</option>{items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
        <input name="qty" type="number" min={1} placeholder="الكمية" required />
        <input name="unitCost" type="number" min={0} step="0.01" placeholder="التكلفة" required />
        <input name="batchNumber" placeholder="رقم الدفعة" />
        <input name="expiryDate" type="date" />
        <button>إضافة الرصيد</button>
      </form>

      <h3>كل الأصناف</h3>
      <table style={{ width: '100%', textAlign: 'right' }}>
        <thead><tr><th>الكود</th><th>الصنف</th><th>التصنيف</th><th>الوحدة</th><th>الرصيد الكلي</th><th>حد الطلب</th><th>متوسط التكلفة</th></tr></thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} style={{ color: i.qty <= i.minQty ? '#dc2626' : undefined }}>
              <td>{i.code}</td><td>{i.name}</td><td>{i.category}</td><td>{i.unit}</td><td>{i.qty}</td><td>{i.minQty}</td><td>{i.avgCost}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}