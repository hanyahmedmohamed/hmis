import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Service { id: string; name: string; category: string; price: string }
interface Priced { id: string; name: string; price: string }
const categories = ['كشف', 'تحاليل', 'أشعة', 'عمليات', 'إقامة', 'أخرى'];
const box = { background: 'white', padding: 20, borderRadius: 12 };

export default function Prices() {
  const { can } = useAuth();
  const canEdit = can('prices.manage');
  const [services, setServices] = useState<Service[]>([]);
  const [drugs, setDrugs] = useState<Priced[]>([]);
  const [items, setItems] = useState<Priced[]>([]);
  const [msg, setMsg] = useState('');

  const load = () => api.get('/prices').then((r) => {
    setServices(r.data.services); setDrugs(r.data.drugs); setItems(r.data.items);
  }).catch(() => setMsg('تعذّر التحميل'));
  useEffect(() => { load(); }, []);

  async function act(fn: () => Promise<unknown>) {
    setMsg('');
    try {
      await fn();
      setMsg('تم الحفظ');
      await load();
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      setMsg(Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ'));
    }
  }

  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    act(async () => {
      await api.post('/prices/services', { name: String(f.get('name')), category: String(f.get('category')), price: Number(f.get('price')) });
      form.reset();
    });
  }

  const priceInput = (id: string, price: string, url: string) => (
    <input type="number" min={0} step="0.01" key={`${id}-${price}`} defaultValue={price} disabled={!canEdit} style={{ width: 100 }}
      onBlur={(e) => { if (e.target.value !== '' && Number(e.target.value) !== Number(price)) act(() => api.put(`${url}/${id}`, { price: Number(e.target.value) })); }} />
  );

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a', padding: 24, display: 'grid', gap: 20, alignContent: 'start' }}>
      <Link to="/">الرئيسية</Link>
      <h2 style={{ margin: 0 }}>قايمة الأسعار</h2>
      <p style={{ margin: 0 }}>{msg}</p>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>الخدمات</h3>
        {canEdit && (
          <form onSubmit={add} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <input name="name" placeholder="اسم الخدمة" required minLength={2} />
            <select name="category">{categories.map((c) => <option key={c}>{c}</option>)}</select>
            <input name="price" type="number" min={0} step="0.01" placeholder="السعر" required />
            <button>إضافة</button>
          </form>
        )}
        <table style={{ width: '100%', textAlign: 'right' }}>
          <thead><tr><th>القسم</th><th>الخدمة</th><th>السعر</th><th></th></tr></thead>
          <tbody>
            {services.map((s) => (
              <tr key={s.id}>
                <td>{s.category}</td><td>{s.name}</td><td>{priceInput(s.id, s.price, '/prices/services')}</td>
                <td>{canEdit && <button onClick={() => { if (confirm('حذف ' + s.name + '؟')) act(() => api.delete(`/prices/services/${s.id}`)); }}>حذف</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {services.length === 0 && <p>لا توجد خدمات</p>}
      </section>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>أسعار الأدوية</h3>
        <table style={{ width: '100%', textAlign: 'right' }}>
          <thead><tr><th>الدواء</th><th>سعر البيع</th></tr></thead>
          <tbody>{drugs.map((d) => <tr key={d.id}><td>{d.name}</td><td>{priceInput(d.id, d.price, '/prices/drug')}</td></tr>)}</tbody>
        </table>
      </section>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>أسعار المستلزمات</h3>
        <table style={{ width: '100%', textAlign: 'right' }}>
          <thead><tr><th>الصنف</th><th>سعر البيع</th></tr></thead>
          <tbody>{items.map((d) => <tr key={d.id}><td>{d.name}</td><td>{priceInput(d.id, d.price, '/prices/item')}</td></tr>)}</tbody>
        </table>
      </section>
    </div>
  );
}
