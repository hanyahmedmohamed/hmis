import React, { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface List { id: string; name: string; isDefault: boolean }
interface Service { id: string; name: string; category: string; price: string; priced: boolean }
interface Priced { id: string; name: string; price: string }
interface PkgItem { id: string; packageId: string; category: string; description: string; qty: number }
interface Company { id: string; name: string; listId: string; listName: string }
interface Rule { companyId: string; category: string; discountPct: string }
interface Special { companyId: string; serviceId: string; service: string; price: string }
interface Fee { category: string; feePct: string }

const categories = ['أشعة', 'تحاليل', 'خدمات', 'أدوية', 'مستلزمات', 'مناظير', 'كلى', 'عيادات', 'أتعاب أطباء', 'مستلزمات خارجي', 'عمليات', 'طوارئ وإسعاف', 'رعاية مركزة', 'علاج طبيعي', 'بنك دم', 'باثولوجي', 'باكدجات'];
const box = { background: 'white', padding: 20, borderRadius: 12 };

export default function Prices() {
  const { can } = useAuth();
  const canEdit = can('prices.manage');
  const [lists, setLists] = useState<List[]>([]);
  const [listId, setListId] = useState('');
  const [services, setServices] = useState<Service[]>([]);
  const [drugs, setDrugs] = useState<Priced[]>([]);
  const [items, setItems] = useState<Priced[]>([]);
  const [pkgItems, setPkgItems] = useState<PkgItem[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [special, setSpecial] = useState<Special[]>([]);
  const [fees, setFees] = useState<Fee[]>([]);
  const [allServices, setAllServices] = useState<{ id: string; name: string }[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [filter, setFilter] = useState('');
  const [msg, setMsg] = useState('');

  async function load(id = listId) {
    try {
      const r = await api.get('/prices', { params: { listId: id || undefined } });
      setLists(r.data.lists); setListId(r.data.current ?? '');
      setServices(r.data.services); setDrugs(r.data.drugs); setItems(r.data.items); setPkgItems(r.data.pkgItems ?? []);
      const c = await api.get('/prices/companies');
      setCompanies(c.data.companies); setRules(c.data.rules); setSpecial(c.data.special);
      setFees(c.data.fees); setAllServices(c.data.services);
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

  const formData = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return [e.currentTarget, new FormData(e.currentTarget)] as const; };

  function addList(e: FormEvent<HTMLFormElement>) {
    const [form, f] = formData(e);
    const copyFrom = String(f.get('copyFrom'));
    act(async () => {
      const r = await api.post('/prices/lists', { name: String(f.get('name')) });
      if (copyFrom) await api.post(`/prices/lists/${r.data.id}/copy`, { listId: copyFrom });
      form.reset();
    });
  }

  function addService(e: FormEvent<HTMLFormElement>) {
    const [form, f] = formData(e);
    act(async () => {
      await api.post('/prices/services', { name: String(f.get('name')), category: String(f.get('category')), price: Number(f.get('price')) }, { params: { listId } });
      form.reset();
    });
  }

  function addPkgItem(e: FormEvent<HTMLFormElement>, packageId: string) {
    const [form, f] = formData(e);
    act(async () => {
      await api.post(`/prices/packages/${packageId}/items`, { category: String(f.get('category')), description: String(f.get('description')), qty: Number(f.get('qty')) });
      form.reset();
    });
  }

  function addCompany(e: FormEvent<HTMLFormElement>) {
    const [form, f] = formData(e);
    act(async () => {
      await api.post('/prices/companies', { name: String(f.get('name')), listId: String(f.get('listId')) });
      form.reset();
    });
  }

  const priceInput = (id: string, price: string, send: (p: number) => Promise<unknown>) => (
    <input type="number" min={0} step="0.01" key={`${id}-${price}-${listId}`} defaultValue={price} disabled={!canEdit} style={{ width: 100 }}
      onBlur={(e) => { if (e.target.value !== '' && Number(e.target.value) !== Number(price)) act(() => send(Number(e.target.value))); }} />
  );

  const pctInput = (key: string, value: string | undefined, send: (p: number) => Promise<unknown>) => (
    <input type="number" min={0} max={100} step="0.01" key={`${key}-${value}`} defaultValue={value ?? ''} placeholder="0" disabled={!canEdit} style={{ width: 80 }}
      onBlur={(e) => { if (e.target.value !== '' && Number(e.target.value) !== Number(value ?? 0)) act(() => send(Number(e.target.value))); }} />
  );

  const shown = filter ? services.filter((s) => s.category === filter) : services;
  const company = companies.find((c) => c.id === companyId);

  if (!canEdit) return <div dir="rtl" style={{ padding: 24 }}><Link to="/">الرئيسية</Link><p>{msg || 'مفيش صلاحية لقايمة الأسعار'}</p></div>;

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a', padding: 24, display: 'grid', gap: 20, alignContent: 'start' }}>
      <Link to="/">الرئيسية</Link>
      <h2 style={{ margin: 0 }}>قوائم الأسعار</h2>
      <p style={{ margin: 0 }}>{msg}</p>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>القايمة</h3>
        <select value={listId} onChange={(e) => load(e.target.value)}>
          {lists.map((l) => <option key={l.id} value={l.id}>{l.name}{l.isDefault ? ' (أساسية)' : ''}</option>)}
        </select>
        <form onSubmit={addList} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <input name="name" placeholder="اسم قايمة جديدة" required minLength={2} />
          <select name="copyFrom"><option value="">قايمة فاضية</option>{lists.map((l) => <option key={l.id} value={l.id}>نسخ من {l.name}</option>)}</select>
          <button>إنشاء قايمة</button>
        </form>
      </section>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>الخدمات</h3>
        <form onSubmit={addService} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <input name="name" placeholder="اسم الخدمة" required minLength={2} />
          <select name="category">{categories.map((c) => <option key={c}>{c}</option>)}</select>
          <input name="price" type="number" min={0} step="0.01" placeholder="السعر" required />
          <button>إضافة</button>
        </form>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ marginBottom: 12 }}>
          <option value="">كل الأقسام</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <table style={{ width: '100%', textAlign: 'right' }}>
          <thead><tr><th>القسم</th><th>الخدمة</th><th>السعر في القايمة دي</th><th></th></tr></thead>
          <tbody>
            {shown.map((s) => (
              <React.Fragment key={s.id}>
                <tr>
                  <td>{s.category}</td>
                  <td>{s.name}{!s.priced && <span style={{ color: '#d97706' }}> (مش مسعّرة)</span>}</td>
                  <td>{priceInput(s.id, s.price, (p) => api.put(`/prices/services/${s.id}`, { price: p }, { params: { listId } }))}</td>
                  <td><button onClick={() => { if (confirm('حذف ' + s.name + ' من كل القوائم؟')) act(() => api.delete(`/prices/services/${s.id}`)); }}>حذف</button></td>
                </tr>
                {s.category === 'باكدجات' && (
                  <tr>
                    <td colSpan={4} style={{ background: '#f8fafc' }}>
                      {pkgItems.filter((p) => p.packageId === s.id).map((p) => (
                        <div key={p.id}>• {p.category}: {p.description} × {p.qty}{' '}
                          <button onClick={() => act(() => api.delete(`/prices/packages/items/${p.id}`))}>✕</button>
                        </div>
                      ))}
                      <form style={{ display: 'flex', gap: 6, marginTop: 6 }} onSubmit={(e) => addPkgItem(e, s.id)}>
                        <select name="category">{categories.filter((c) => c !== 'باكدجات').map((c) => <option key={c}>{c}</option>)}</select>
                        <input name="description" placeholder="البند" required minLength={2} />
                        <input name="qty" type="number" min={1} defaultValue={1} style={{ width: 60 }} />
                        <button>+ بند</button>
                      </form>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p>لا توجد خدمات</p>}
      </section>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>نسبة الخدمة الطبية لكل قسم (%)</h3>
        <p style={{ marginTop: 0, color: '#64748b' }}>بتتضاف على السعر بعد الخصم.</p>
        <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
          {categories.map((c) => (
            <label key={c}>{c} {pctInput(`fee-${c}`, fees.find((f) => f.category === c)?.feePct, (pct) => api.put('/prices/fees', { category: c, pct }))}</label>
          ))}
        </div>
      </section>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>الشركات</h3>
        <form onSubmit={addCompany} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <input name="name" placeholder="اسم الشركة" required minLength={2} />
          <select name="listId" required>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
          <button>إضافة / تغيير القايمة</button>
        </form>
        <select value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
          <option value="">اختار شركة</option>
          {companies.map((c) => <option key={c.id} value={c.id}>{c.name} ← {c.listName}</option>)}
        </select>

        {company && (
          <div style={{ marginTop: 16 }}>
            <h4>خصم {company.name} على الأقسام (%)</h4>
            <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
              {categories.map((c) => (
                <label key={c}>{c} {pctInput(`rule-${company.id}-${c}`, rules.find((r) => r.companyId === company.id && r.category === c)?.discountPct, (pct) => api.put(`/prices/companies/${company.id}/discount`, { category: c, pct }))}</label>
              ))}
            </div>

            <h4>أسعار خاصة (بتغلب الخصم ونسبة الخدمة)</h4>
            {special.filter((p) => p.companyId === company.id).map((p) => (
              <div key={p.serviceId}>{p.service}: {p.price}{' '}
                <button onClick={() => act(() => api.delete(`/prices/companies/${company.id}/service/${p.serviceId}`))}>حذف</button>
              </div>
            ))}
            <form style={{ display: 'flex', gap: 8, marginTop: 8 }} onSubmit={(e) => {
              const [form, f] = formData(e);
              act(async () => { await api.put(`/prices/companies/${company.id}/service/${String(f.get('serviceId'))}`, { price: Number(f.get('price')) }); form.reset(); });
            }}>
              <select name="serviceId" required><option value="">الخدمة</option>{allServices.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
              <input name="price" type="number" min={0} step="0.01" placeholder="السعر الخاص" required />
              <button>حفظ</button>
            </form>
          </div>
        )}
      </section>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>أسعار الأدوية</h3>
        <table style={{ width: '100%', textAlign: 'right' }}>
          <thead><tr><th>الدواء</th><th>سعر البيع</th></tr></thead>
          <tbody>{drugs.map((d) => <tr key={d.id}><td>{d.name}</td><td>{priceInput(d.id, d.price, (p) => api.put(`/prices/drug/${d.id}`, { price: p }))}</td></tr>)}</tbody>
        </table>
      </section>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>أسعار المستلزمات</h3>
        <table style={{ width: '100%', textAlign: 'right' }}>
          <thead><tr><th>الصنف</th><th>سعر البيع</th></tr></thead>
          <tbody>{items.map((d) => <tr key={d.id}><td>{d.name}</td><td>{priceInput(d.id, d.price, (p) => api.put(`/prices/item/${d.id}`, { price: p }))}</td></tr>)}</tbody>
        </table>
      </section>
    </div>
  );
}
