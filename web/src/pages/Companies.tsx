import { t, useLang, dir } from '../lang';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { both } from '../names';

interface List { id: string; name: string; nameEn: string | null }
interface Company { id: string; name: string; nameEn: string | null; listId: string }
interface Rule { companyId: string; category: string; discountPct: string; feePct: string }
interface Special { companyId: string; serviceId: string; price: string }
interface Service { id: string; code: string; name: string; nameEn: string | null }
interface Cat { name: string; nameEn: string | null }

const box = { background: 'white', padding: 20, borderRadius: 12 };

export default function Companies() {
  useLang();
  const { can } = useAuth();
  const [lists, setLists] = useState<List[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [special, setSpecial] = useState<Special[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<Cat[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [quote, setQuote] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    try {
      const [p, c, s, k] = await Promise.all([api.get('/prices'), api.get('/prices/companies'), api.get('/catalog'), api.get('/categories')]);
      setLists(p.data.lists);
      setCompanies(c.data.companies); setRules(c.data.rules); setSpecial(c.data.special);
      setServices(s.data); setCategories(k.data);
    } catch {
      setMsg(t('تعذّر التحميل'));
    }
  }
  useEffect(() => { load(); }, []);

  async function act(fn: () => Promise<unknown>) {
    setMsg('');
    try {
      await fn();
      setMsg(t('تم الحفظ'));
      await load();
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      setMsg(Array.isArray(m) ? m.join(' - ') : (m ?? t('حصل خطأ')));
    }
  }

  const fd = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return [e.currentTarget, new FormData(e.currentTarget)] as const; };
  const company = companies.find((c) => c.id === companyId);
  const rule = (cat: string) => rules.find((r) => r.companyId === companyId && r.category === cat);
  const svcLabel = (id: string) => { const s = services.find((x) => x.id === id); return s ? `${s.code} - ${both(s.name, s.nameEn)}` : id; };
  const svcOptions = services.map((s) => <option key={s.id} value={s.id}>{s.code} - {both(s.name, s.nameEn)}</option>);

  const pct = (key: string, value: string | undefined, send: (p: number) => Promise<unknown>) => (
    <input type="number" min={0} max={100} step="0.01" key={`${key}-${value}`} defaultValue={value && Number(value) !== 0 ? value : ''} placeholder="0" style={{ width: 80 }}
      onBlur={(e) => { const n = e.target.value === '' ? 0 : Number(e.target.value); if (n !== Number(value ?? 0)) act(() => send(n)); }} />
  );

  async function check(e: FormEvent<HTMLFormElement>) {
    const [, f] = fd(e);
    setQuote('');
    try {
      const r = await api.get('/prices/quote', { params: { serviceId: String(f.get('serviceId')), companyId } });
      setQuote(`${t("السعر النهائي")}: ${r.data.price}${r.data.source === 'special' ? t(' (سعر خاص)') : ''}`);
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      setQuote(m ?? t('تعذّر الحساب'));
    }
  }

  if (!can('prices.manage')) return <div dir={dir()} style={{ padding: 24 }}><Link to="/">{t("الرئيسية")}</Link><p>{t("مفيش صلاحية")}</p></div>;

  return (
    <div dir={dir()} style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a', padding: 24, display: 'grid', gap: 20, alignContent: 'start' }}>
      <div><Link to="/">{t("الرئيسية")}</Link> | <Link to="/catalog">{t("دليل الخدمات")}</Link> | <Link to="/prices">{t("قوائم الأسعار")}</Link></div>
      <h2 style={{ margin: 0 }}>{t("الشركات")}</h2>
      {msg && <p style={{ margin: 0 }}>{msg}</p>}

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>{t("شركة جديدة")}</h3>
        <form onSubmit={(e) => {
          const [form, f] = fd(e);
          const nameEn = String(f.get('nameEn')).trim();
          act(async () => {
            const r = await api.post('/prices/companies', { name: String(f.get('name')), listId: String(f.get('listId')) });
            if (nameEn) await api.put(`/names/company/${r.data.id}`, { nameEn });
            form.reset();
          });
        }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input name="name" placeholder={t("الاسم بالعربي")} required minLength={2} />
          <input name="nameEn" placeholder="English name" dir="ltr" />
          <select name="listId" required><option value="">{t("قايمة الأسعار")}</option>{lists.map((l) => <option key={l.id} value={l.id}>{both(l.name, l.nameEn)}</option>)}</select>
          <button>{t("إضافة")}</button>
        </form>
        <h4>{t("اختار شركة للتعديل")}</h4>
        <select value={companyId} onChange={(e) => { setCompanyId(e.target.value); setQuote(''); }}>
          <option value="">—</option>
          {companies.map((c) => <option key={c.id} value={c.id}>{both(c.name, c.nameEn)}</option>)}
        </select>
      </section>

      {company && (
        <>
          <section style={box}>
            <h3 style={{ marginTop: 0 }}>{both(company.name, company.nameEn)}</h3>
            <form key={company.id + company.name + (company.nameEn ?? '')} onSubmit={(e) => { const [, f] = fd(e); act(() => api.put(`/names/company/${company.id}`, { name: String(f.get('name')), nameEn: String(f.get('nameEn')) })); }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              <input name="name" defaultValue={company.name} required minLength={2} />
              <input name="nameEn" defaultValue={company.nameEn ?? ''} dir="ltr" placeholder="English name" />
              <button>{t("حفظ الأسماء")}</button>
            </form>
            <h4 style={{ margin: '0 0 8px' }}>{t("قايمة الأسعار")}</h4>
            <select value={company.listId} onChange={(e) => act(() => api.post('/prices/companies', { name: company.name, listId: e.target.value }))}>
              {lists.map((l) => <option key={l.id} value={l.id}>{both(l.name, l.nameEn)}</option>)}
            </select>
          </section>

          <section style={box}>
            <h3 style={{ marginTop: 0 }}>{t("الخصم ونسبة الخدمة الطبية لكل قسم")}</h3>
            <table style={{ width: '100%', textAlign: 'start' }}>
              <thead><tr><th>{t("القسم")}</th><th>{t("خصم %")}</th><th>{t("نسبة الخدمة %")}</th></tr></thead>
              <tbody>
                {categories.map((c) => (
                  <tr key={c.name}>
                    <td>{both(c.name, c.nameEn)}</td>
                    <td>{pct(`d-${companyId}-${c.name}`, rule(c.name)?.discountPct, (p) => api.put(`/prices/companies/${companyId}/discount`, { category: c.name, pct: p }))}</td>
                    <td>{pct(`f-${companyId}-${c.name}`, rule(c.name)?.feePct, (p) => api.put(`/prices/companies/${companyId}/fee`, { category: c.name, pct: p }))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section style={box}>
            <h3 style={{ marginTop: 0 }}>{t("أسعار خاصة لخدمات معينة")}</h3>
            <p style={{ marginTop: 0, color: '#64748b' }}>{t("السعر الخاص هو السعر النهائي، من غير خصم ولا نسبة خدمة")}.</p>
            {special.filter((p) => p.companyId === companyId).map((p) => (
              <div key={p.serviceId}>{svcLabel(p.serviceId)}: {p.price}{' '}
                <button onClick={() => act(() => api.delete(`/prices/companies/${companyId}/service/${p.serviceId}`))}>{t("حذف")}</button>
              </div>
            ))}
            <form style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }} onSubmit={(e) => { const [form, f] = fd(e); act(async () => { await api.put(`/prices/companies/${companyId}/service/${String(f.get('serviceId'))}`, { price: Number(f.get('price')) }); form.reset(); }); }}>
              <select name="serviceId" required><option value="">{t("الخدمة")}</option>{svcOptions}</select>
              <input name="price" type="number" min={0} step="0.01" placeholder={t("السعر الخاص")} required />
              <button>{t("حفظ")}</button>
            </form>
          </section>

          <section style={box}>
            <h3 style={{ marginTop: 0 }}>{t("جرّب السعر النهائي")}</h3>
            <form style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} onSubmit={check}>
              <select name="serviceId" required><option value="">{t("الخدمة")}</option>{svcOptions}</select>
              <button>{t("احسب")}</button>
            </form>
            {quote && <p><strong>{quote}</strong></p>}
          </section>
        </>
      )}
    </div>
  );
}

