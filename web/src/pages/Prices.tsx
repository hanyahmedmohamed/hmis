import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface List { id: string; name: string; isDefault: boolean }
interface Service { id: string; name: string; category: string; price: string; priced: boolean }
interface Priced { id: string; name: string; price: string }

const categories = ['أشعة', 'تحاليل', 'خدمات', 'أدوية', 'مستلزمات', 'مناظير', 'كلى', 'عيادات', 'أتعاب أطباء', 'مستلزمات خارجي', 'عمليات', 'طوارئ وإسعاف', 'رعاية مركزة', 'علاج طبيعي', 'بنك دم', 'باثولوجي', 'باكدجات'];
const box = { background: 'white', padding: 20, borderRadius: 12 };

export default function Prices() {
  const { can } = useAuth();
  const [lists, setLists] = useState<List[]>([]);
  const [listId, setListId] = useState('');
  const [services, setServices] = useState<Service[]>([]);
  const [drugs, setDrugs] = useState<Priced[]>([]);
  const [items, setItems] = useState<Priced[]>([]);
  const [filter, setFilter] = useState('');
  const [msg, setMsg] = useState('');

  async function load(id = listId) {
    try {
      const r = await api.get('/prices', { params: { listId: id || undefined } });
      setLists(r.data.lists); setListId(r.data.current ?? '');
      setServices(r.data.services); setDrugs(r.data.drugs); setItems(r.data.items);
    } catch {
      setMsg('تعذّر التحميل (محتاج صلاحية قايمة الأسعار)');
    }
  }
  useEffect(() => { load(''); }, []);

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

  const fd = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return [e.currentTarget, new FormData(e.currentTarget)] as const; };

  function addList(e: FormEvent<HTMLFormElement>) {
    const [form, f] = fd(e);
    const copyFrom = String(f.get('copyFrom'));
    act(async () => {
      const r = await api.post('/prices/lists', { name: String(f.get('name')) });
      if (copyFrom) await api.post(`/prices/lists/${r.data.id}/copy`, { listId: copyFrom });
      form.reset();
      await load(r.data.id);
    });
  }

  function addService(e: FormEvent<HTMLFormElement>) {
    const [form, f] = fd(e);
    act(async () => {
      await api.post('/prices/services', { name: String(f.get('name')), category: String(f.get('category')), price: Number(f.get('price')) }, { params: { listId } });
      form.reset();
    });
  }

  function addExisting(e: FormEvent<HTMLFormElement>) {
    const [form, f] = fd(e);
    act(async () => {
      await api.put(`/prices/services/${String(f.get('serviceId'))}`, { price: Number(f.get('price')) }, { params: { listId } });
      form.reset();
    });
  }

  const priceInput = (id: string, price: string, send: (p: number) => Promise<unknown>) => (
    <input type="number" min={0} step="0.01" key={`${id}-${price}-${listId}`} defaultValue={price} style={{ width: 100 }}
      onBlur={(e) => { if (e.target.value !== '' && Number(e.target.value) !== Number(price)) act(() => send(Number(e.target.value))); }} />
  );

  if (!can('prices.manage')) return <div dir="rtl" style={{ padding: 24 }}><Link to="/">الرئيسية</Link><p>مفيش صلاحية لقوائم الأسعار</p></div>;

  const inList = services.filter((s) => s.priced && (!filter || s.category === filter));
  const notInList = services.filter((s) => !s.priced);
  const currentName = lists.find((l) => l.id === listId)?.name ?? '';

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a', padding: 24, display: 'grid', gap: 20, alignContent: 'start' }}>
      <div><Link to="/">الرئيسية</Link> | <Link to="/companies">الشركات</Link></div>
      <h2 style={{ margin: 0 }}>قوائم الأسعار</h2>
      {msg && <p style={{ margin: 0 }}>{msg}</p>}

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>اختار القايمة</h3>
        <select value={listId} onChange={(e) => load(e.target.value)}>
          {lists.map((l) => <option key={l.id} value={l.id}>{l.name}{l.isDefault ? ' (أساسية)' : ''}</option>)}
        </select>
        <h4>قايمة جديدة</h4>
        <form onSubmit={addList} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input name="name" placeholder="اسم القايمة" required minLength={2} />
          <select name="copyFrom"><option value="">قايمة فاضية</option>{lists.map((l) => <option key={l.id} value={l.id}>نسخ أسعار {l.name}</option>)}</select>
          <button>إنشاء</button>
        </form>
      </section>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>خدمات: {currentName}</h3>
        <h4 style={{ margin: '0 0 8px' }}>خدمة جديدة</h4>
        <form onSubmit={addService} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input name="name" placeholder="اسم الخدمة" required minLength={2} />
          <select name="category">{categories.map((c) => <option key={c}>{c}</option>)}</select>
          <input name="price" type="number" min={0} step="0.01" placeholder="السعر" required />
          <button>إضافة للقايمة دي</button>
        </form>
        {notInList.length > 0 && (
          <>
            <h4 style={{ margin: '16px 0 8px' }}>إضافة خدمة موجودة في قايمة تانية</h4>
            <form onSubmit={addExisting} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select name="serviceId" required><option value="">الخدمة</option>{notInList.map((s) => <option key={s.id} value={s.id}>{s.category} - {s.name}</option>)}</select>
              <input name="price" type="number" min={0} step="0.01" placeholder="السعر" required />
              <button>إضافة</button>
            </form>
          </>
        )}
        <div style={{ margin: '16px 0 8px' }}>
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">كل الأقسام</option>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <table style={{ width: '100%', textAlign: 'right' }}>
          <thead><tr><th>القسم</th><th>الخدمة</th><th>السعر</th><th></th></tr></thead>
          <tbody>
            {inList.map((s) => (
              <tr key={s.id}>
                <td>{s.category}</td><td>{s.name}</td>
                <td>{priceInput(s.id, s.price, (p) => api.put(`/prices/services/${s.id}`, { price: p }, { params: { listId } }))}</td>
                <td><button onClick={() => { if (confirm('حذف ' + s.name + ' من كل القوائم؟')) act(() => api.delete(`/prices/services/${s.id}`)); }}>حذف</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {inList.length === 0 && <p>مفيش خدمات في القايمة دي</p>}
      </section>

      <details style={box}>
        <summary>أسعار الأدوية والمستلزمات (من المخازن)</summary>
        <table style={{ width: '100%', textAlign: 'right', marginTop: 12 }}>
          <thead><tr><th>الدواء</th><th>سعر البيع</th></tr></thead>
          <tbody>{drugs.map((d) => <tr key={d.id}><td>{d.name}</td><td>{priceInput(d.id, d.price, (p) => api.put(`/prices/drug/${d.id}`, { price: p }))}</td></tr>)}</tbody>
        </table>
        <table style={{ width: '100%', textAlign: 'right', marginTop: 12 }}>
          <thead><tr><th>المستلزم</th><th>سعر البيع</th></tr></thead>
          <tbody>{items.map((d) => <tr key={d.id}><td>{d.name}</td><td>{priceInput(d.id, d.price, (p) => api.put(`/prices/item/${d.id}`, { price: p }))}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}
