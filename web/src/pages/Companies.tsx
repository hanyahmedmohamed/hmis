import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface List { id: string; name: string }
interface Company { id: string; name: string; listId: string; listName: string }
interface Rule { companyId: string; category: string; discountPct: string; feePct: string }
interface Special { companyId: string; serviceId: string; service: string; price: string }

const categories = ['أشعة', 'تحاليل', 'خدمات', 'أدوية', 'مستلزمات', 'مناظير', 'كلى', 'عيادات', 'أتعاب أطباء', 'مستلزمات خارجي', 'عمليات', 'طوارئ وإسعاف', 'رعاية مركزة', 'علاج طبيعي', 'بنك دم', 'باثولوجي', 'باكدجات'];
const box = { background: 'white', padding: 20, borderRadius: 12 };

export default function Companies() {
  const { can } = useAuth();
  const [lists, setLists] = useState<List[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [special, setSpecial] = useState<Special[]>([]);
  const [services, setServices] = useState<{ id: string; name: string }[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [quote, setQuote] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    try {
      const [p, c] = await Promise.all([api.get('/prices'), api.get('/prices/companies')]);
      setLists(p.data.lists);
      setCompanies(c.data.companies); setRules(c.data.rules); setSpecial(c.data.special); setServices(c.data.services);
    } catch {
      setMsg('تعذّر التحميل');
    }
  }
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

  const fd = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return [e.currentTarget, new FormData(e.currentTarget)] as const; };
  const company = companies.find((c) => c.id === companyId);
  const rule = (cat: string) => rules.find((r) => r.companyId === companyId && r.category === cat);

  const pct = (key: string, value: string | undefined, send: (p: number) => Promise<unknown>) => (
    <input type="number" min={0} max={100} step="0.01" key={`${key}-${value}`} defaultValue={value && Number(value) !== 0 ? value : ''} placeholder="0" style={{ width: 80 }}
      onBlur={(e) => { const n = e.target.value === '' ? 0 : Number(e.target.value); if (n !== Number(value ?? 0)) act(() => send(n)); }} />
  );

  async function check(e: FormEvent<HTMLFormElement>) {
    const [, f] = fd(e);
    setQuote('');
    try {
      const r = await api.get('/prices/quote', { params: { serviceId: String(f.get('serviceId')), companyId } });
      setQuote(`السعر النهائي: ${r.data.price}${r.data.source === 'special' ? ' (سعر خاص)' : ''}`);
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      setQuote(m ?? 'تعذّر الحساب');
    }
  }

  if (!can('prices.manage')) return <div dir="rtl" style={{ padding: 24 }}><Link to="/">الرئيسية</Link><p>مفيش صلاحية</p></div>;

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a', padding: 24, display: 'grid', gap: 20, alignContent: 'start' }}>
      <div><Link to="/">الرئيسية</Link> | <Link to="/prices">قوائم الأسعار</Link></div>
      <h2 style={{ margin: 0 }}>الشركات</h2>
      {msg && <p style={{ margin: 0 }}>{msg}</p>}

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>شركة جديدة</h3>
        <form onSubmit={(e) => { const [form, f] = fd(e); act(async () => { await api.post('/prices/companies', { name: String(f.get('name')), listId: String(f.get('listId')) }); form.reset(); }); }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input name="name" placeholder="اسم الشركة" required minLength={2} />
          <select name="listId" required><option value="">قايمة الأسعار</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
          <button>إضافة</button>
        </form>
        <h4>اختار شركة للتعديل</h4>
        <select value={companyId} onChange={(e) => { setCompanyId(e.target.value); setQuote(''); }}>
          <option value="">—</option>
          {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </section>

      {company && (
        <>
          <section style={box}>
            <h3 style={{ marginTop: 0 }}>{company.name}: قايمة الأسعار</h3>
            <select value={company.listId} onChange={(e) => act(() => api.post('/prices/companies', { name: company.name, listId: e.target.value }))}>
              {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </section>

          <section style={box}>
            <h3 style={{ marginTop: 0 }}>الخصم ونسبة الخدمة الطبية لكل قسم</h3>
            <table style={{ width: '100%', textAlign: 'right' }}>
              <thead><tr><th>القسم</th><th>خصم %</th><th>نسبة الخدمة %</th></tr></thead>
              <tbody>
                {categories.map((c) => (
                  <tr key={c}>
                    <td>{c}</td>
                    <td>{pct(`d-${companyId}-${c}`, rule(c)?.discountPct, (p) => api.put(`/prices/companies/${companyId}/discount`, { category: c, pct: p }))}</td>
                    <td>{pct(`f-${companyId}-${c}`, rule(c)?.feePct, (p) => api.put(`/prices/companies/${companyId}/fee`, { category: c, pct: p }))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section style={box}>
            <h3 style={{ marginTop: 0 }}>أسعار خاصة لخدمات معينة</h3>
            <p style={{ marginTop: 0, color: '#64748b' }}>السعر الخاص هو السعر النهائي، من غير خصم ولا نسبة خدمة.</p>
            {special.filter((p) => p.companyId === companyId).map((p) => (
              <div key={p.serviceId}>{p.service}: {p.price}{' '}
                <button onClick={() => act(() => api.delete(`/prices/companies/${companyId}/service/${p.serviceId}`))}>حذف</button>
              </div>
            ))}
            <form style={{ display: 'flex', gap: 8, marginTop: 8 }} onSubmit={(e) => { const [form, f] = fd(e); act(async () => { await api.put(`/prices/companies/${companyId}/service/${String(f.get('serviceId'))}`, { price: Number(f.get('price')) }); form.reset(); }); }}>
              <select name="serviceId" required><option value="">الخدمة</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <input name="price" type="number" min={0} step="0.01" placeholder="السعر الخاص" required />
              <button>حفظ</button>
            </form>
          </section>

          <section style={box}>
            <h3 style={{ marginTop: 0 }}>جرّب السعر النهائي</h3>
            <form style={{ display: 'flex', gap: 8 }} onSubmit={check}>
              <select name="serviceId" required><option value="">الخدمة</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <button>احسب</button>
            </form>
            {quote && <p><strong>{quote}</strong></p>}
          </section>
        </>
      )}
    </div>
  );
}
