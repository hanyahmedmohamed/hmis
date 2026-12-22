import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Item { id: string; name: string; unit: string; qty: number; minQty: number }
interface Move { id: string; item: string; type: string; qty: number; unitCost: string | null; supplier: string | null; department: string | null; createdAt: string }
interface Data { items: Item[]; suppliers: { id: string; name: string }[]; moves: Move[] }

export default function Inventory() {
  const [data, setData] = useState<Data>({ items: [], suppliers: [], moves: [] });
  const [type, setType] = useState('in');
  const [msg, setMsg] = useState('');

  const load = () => api.get('/inventory').then((r) => setData(r.data)).catch(() => setMsg('تعذّر التحميل'));
  useEffect(() => { load(); }, []);

  async function send(e: FormEvent<HTMLFormElement>, url: string) {
    e.preventDefault();
    const form = e.currentTarget;
    const body: Record<string, string | number> = {};
    new FormData(form).forEach((v, k) => {
      if (v !== '') body[k] = ['qty', 'minQty', 'unitCost'].includes(k) ? Number(v) : String(v);
    });
    try {
      await api.post(url, body);
      form.reset();
      setMsg('تم الحفظ');
      load();
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      setMsg(Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ'));
    }
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>المخازن والمشتريات</h1>
        <Link to="/">الرئيسية</Link>
      </header>
      <p>{msg}</p>

      <h3>صنف جديد</h3>
      <form onSubmit={(e) => send(e, '/inventory/items')}>
        <input name="name" placeholder="اسم الصنف" required />
        <input name="unit" placeholder="الوحدة (علبة، قطعة)" required />
        <input name="minQty" type="number" min={0} placeholder="حد الطلب" required />
        <button>إضافة</button>
      </form>

      <h3>مورد جديد</h3>
      <form onSubmit={(e) => send(e, '/inventory/suppliers')}>
        <input name="name" placeholder="اسم المورد" required />
        <input name="phone" placeholder="التليفون" />
        <button>إضافة</button>
      </form>

      <h3>حركة مخزن</h3>
      <form onSubmit={(e) => send(e, '/inventory/moves')}>
        <select name="type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="in">توريد (شراء)</option>
          <option value="out">صرف لقسم</option>
        </select>
        <select name="itemId" required>
          <option value="">الصنف</option>
          {data.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
        <input name="qty" type="number" min={1} placeholder="الكمية" required />
        {type === 'in' ? (
          <>
            <select name="supplierId" required>
              <option value="">المورد</option>
              {data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <input name="unitCost" type="number" min={0} step="0.01" placeholder="سعر الوحدة" required />
          </>
        ) : <input name="department" placeholder="القسم" required />}
        <button>تسجيل</button>
      </form>

      <h3>الأرصدة</h3>
      <table style={{ width: '100%', textAlign: 'right' }}>
        <thead><tr><th>الصنف</th><th>الرصيد</th><th>الوحدة</th><th>حد الطلب</th></tr></thead>
        <tbody>
          {data.items.map((i) => (
            <tr key={i.id} style={{ color: i.qty <= i.minQty ? '#dc2626' : undefined }}>
              <td>{i.name}</td><td>{i.qty}</td><td>{i.unit}</td><td>{i.minQty}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>آخر الحركات</h3>
      <table style={{ width: '100%', textAlign: 'right' }}>
        <thead><tr><th>التاريخ</th><th>النوع</th><th>الصنف</th><th>الكمية</th><th>المورد / القسم</th><th>سعر الوحدة</th></tr></thead>
        <tbody>
          {data.moves.map((m) => (
            <tr key={m.id}>
              <td>{new Date(m.createdAt).toLocaleDateString('ar-EG')}</td>
              <td>{m.type === 'in' ? 'توريد' : 'صرف'}</td>
              <td>{m.item}</td><td>{m.qty}</td><td>{m.supplier ?? m.department}</td><td>{m.unitCost}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
