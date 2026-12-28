import { t, useLang, dir } from '../lang';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { both, searchText } from '../names';
import CompanyCopay from './CompanyCopay';
import type { Rule as CopayRule } from './CompanyCopay';

interface List { id: string; name: string; nameEn: string | null }
interface Company { id: string; name: string; nameEn: string | null; listId: string; discountPct: string; isCash?: boolean }
interface Rule { companyId: string; category: string; discountPct: string | null; feePct: string | null }
interface ListRule { listId: string; category: string; feePct: string; feeServiceId: string | null }
interface Special { companyId: string; serviceId: string; price: string }
interface Service { id: string; code: string; name: string; nameEn: string | null; category: string }
interface Cat { name: string; nameEn: string | null }
interface Effective { serviceId: string; price: number; source: 'own' | 'derived'; fromListId: string }

const box = { background: 'white', padding: 20, borderRadius: 12 };
const SHOW_MAX = 100;

export default function Companies() {
  useLang();
  const { can, user } = useAuth();
  const [lists, setLists] = useState<List[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [listRules, setListRules] = useState<ListRule[]>([]);
  const [special, setSpecial] = useState<Special[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<Cat[]>([]);
  const [effective, setEffective] = useState<Effective[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [search, setSearch] = useState('');
  const [quote, setQuote] = useState('');
  const [msg, setMsg] = useState('');
  const [category, setCategory] = useState('');
  const [copay, setCopay] = useState<CopayRule[]>([]);
  const [copayDrafts, setCopayDrafts] = useState<Record<string, { type: string; value: string }>>({});
  const [copayVersion, setCopayVersion] = useState(0);
  const [listCopayRules, setListCopayRules] = useState<{ serviceId: string; type: string; value: string }[]>([]);

  async function load() {
    try {
      const [p, c, s, k] = await Promise.all([api.get('/prices'), api.get('/prices/companies'), api.get('/catalog'), api.get('/categories')]);
      setLists(p.data.lists);
      setCompanies(c.data.companies); setRules(c.data.rules); setSpecial(c.data.special); setListRules(c.data.listRules);
      setServices(s.data); setCategories(k.data);
    } catch {
      setMsg(t('تعذّر التحميل'));
    }
  }
  useEffect(() => { load(); }, []);

  const company = companies.find((c) => c.id === companyId);
  const companyListId = company?.listId ?? '';

  // الأسعار الفعلية للقايمة المربوطة بالشركة (تشمل القوايم المبنية على قايمة)
  useEffect(() => {
    if (!companyListId) { setEffective([]); return; }
    let live = true;
    setListCopayRules([]);
    api.get(`/list-base/${companyListId}/copay`)
      .then((r) => { if (live) setListCopayRules(r.data); })
      .catch(() => { if (live) setListCopayRules([]); });
    api.get(`/list-base/${companyListId}/effective`)
      .then((r) => { if (live) setEffective(r.data); })
      .catch(() => { if (live) setEffective([]); });
    return () => { live = false; };
  }, [companyListId]);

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
  const rule = (cat: string) => rules.find((r) => r.companyId === companyId && r.category === cat);
  const listRule = (cat: string) => listRules.find((r) => r.listId === companyListId && r.category === cat);
  const svcLabel = (id: string) => { const s = services.find((x) => x.id === id); return s ? `${s.code} - ${both(s.name, s.nameEn)}` : id; };
  const svcOptions = services.map((s) => <option key={s.id} value={s.id}>{s.code} - {both(s.name, s.nameEn)}</option>);
  const general = Number(company?.discountPct ?? 0) || 0;

  // فاضي = مش مكتوبة (الخصم ياخد العام، والنسبة تاخد نسبة القايمة). 0 مكتوبة = صفر فعلًا
  const pct = (key: string, value: string | null | undefined, send: (p: number | null) => Promise<unknown>, ph = '0') => (
    <input type="number" min={0} max={100} step="0.01" key={`${key}-${value ?? ''}`} defaultValue={value ?? ''} placeholder={ph} style={{ width: 80 }}
      onBlur={(e) => {
        const n = e.target.value === '' ? null : Number(e.target.value);
        if (n !== (value == null ? null : Number(value))) act(() => send(n));
      }} />
  );

  async function check(e: FormEvent<HTMLFormElement>) {
    const [, f] = fd(e);
    setQuote('');
    try {
      const r = await api.get('/prices/quote', { params: { serviceId: String(f.get('serviceId')), companyId } });
      const d = r.data as { price: number; source: 'special' | 'calculated'; listPrice: number | null; discountPct: number; fee: { pct: number; amount: number; serviceId: string | null } | null };
      let s = `${t("السعر النهائي")}: ${d.price}`;
      if (d.source === 'special') {
        s += t(' (سعر خاص)');
      } else {
        if (d.discountPct) s += ` (${t("بعد خصم")} ${d.discountPct}% ${t("من")} ${d.listPrice})`;
        if (d.fee) s += ` + ${t("خدمة طبية")} ${d.fee.pct}% = ${d.fee.amount}${d.fee.serviceId ? ` [${svcLabel(d.fee.serviceId)}]` : ''}`;
      }
      setQuote(s);
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string } } }).response?.data?.message;
      setQuote(m ?? t('تعذّر الحساب'));
    }
  }

  // تعديل تحمّل خدمة من جوه الجدول. "تلقائي" = يمشي على القسم أو العقد
  const copayCell = (s: Service) => {
    if (company?.isCash) return copayOf(s);
    const own = copay.find((x) => x.serviceId === s.id && x.type);
    const key = `${companyId}|${s.id}`;
    const d = copayDrafts[key] ?? { type: own?.type ?? '', value: own?.value != null ? String(Number(own.value)) : '' };
    const edit = (patch: Partial<typeof d>) => setCopayDrafts({ ...copayDrafts, [key]: { ...d, ...patch } });
    const save = () => {
      if (d.type && (d.value === '' || Number(d.value) < 0 || (d.type === 'pct' && Number(d.value) > 100))) {
        setMsg(t('اكتب قيمة تحمّل صح (النسبة من 0 إلى 100)'));
        return;
      }
      act(async () => {
        if (d.type) await api.put('/copay-rules', { companyId, serviceId: s.id, type: d.type, value: Number(d.value) });
        else if (own) await api.delete(`/copay-rules/${own.id}`);
        setCopayDrafts(({ [key]: _, ...rest }) => rest);
        setCopayVersion((v) => v + 1);
      });
    };
    return (
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <select value={d.type} onChange={(e) => edit({ type: e.target.value })}>
          <option value="">{t('تلقائي')}</option>
          <option value="pct">{t('نسبة %')}</option>
          <option value="amount">{t('مبلغ')}</option>
        </select>
        <input type="number" min={0} max={d.type === 'pct' ? 100 : undefined} step="0.01" value={d.value} disabled={!d.type}
          onChange={(e) => edit({ value: e.target.value })} style={{ width: 80 }} />
        <button type="button" disabled={!copayDrafts[key]} onClick={save}>{t('حفظ')}</button>
        {!own && !copayDrafts[key] && <small style={{ color: '#64748b' }}>{copayOf(s)}</small>}
      </div>
    );
  };

  if (!can('prices.manage')) return <div dir={dir()} style={{ padding: 24 }}><Link to="/">{t("الرئيسية")}</Link><p>{t("مفيش صلاحية")}</p></div>;

  const effMap = new Map(effective.map((e) => [e.serviceId, e]));
  const specialMap = new Map(special.filter((p) => p.companyId === companyId).map((p) => [p.serviceId, p.price]));
  const q = search.trim().toLowerCase();
  // خدمات العيادات بتظهر حتى لو لسه من غير سعر
  const matches = services.filter((s) => (effMap.has(s.id) || specialMap.has(s.id) || s.category === 'عيادات')
    && (!category || s.category === category) && (!q || searchText(s.code, s.name, s.nameEn).includes(q)));
  const isAdmin = user?.role === 'admin';

  // نفس ترتيب الفاتورة: الخدمة، وبعدين القسم، وبعدين العقد كله
  const copayOf = (s: Service) => {
    if (company?.isCash) return t('نقدي: المريض يدفع الكل');
    const own = copay.find((x) => x.serviceId === s.id && x.type);
    const fromList = listCopayRules.find((x) => x.serviceId === s.id);
    if (!own && fromList) return `${fromList.type === 'pct' ? `${Number(fromList.value)}%` : `${Number(fromList.value)} ${t('جنيه')}`} (${t('القايمة')})`;
    const r = own
      ?? copay.find((x) => !x.serviceId && x.category === s.category && x.type)
      ?? copay.find((x) => !x.serviceId && !x.category && x.type);
    if (!r) return t('مفيش');
    const value = r.type === 'pct' ? `${Number(r.value)}%` : `${Number(r.value)} ${t('جنيه')}`;
    return `${value} (${r.serviceId ? t('الخدمة') : r.category ? t('القسم') : t('العقد')})`;
  };
  const align = { textAlign: dir() === 'rtl' ? 'right' : 'left' } as const;

  return (
    <div className="page" dir={dir()}>
      <header className="page-top">
        <h1>{t("الشركات")}</h1>
        <nav>
          <Link to="/">{t("الرئيسية")}</Link>
          <Link to="/catalog">{t("دليل الخدمات")}</Link>
          <Link to="/prices">{t("قوائم الأسعار")}</Link>
        </nav>
      </header>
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
        <select value={companyId} onChange={(e) => { setCompanyId(e.target.value); setQuote(''); setSearch(''); setCategory(''); setCopay([]); }}>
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
            <h4 style={{ margin: '16px 0 8px' }}>{t("خصم عام على الشركة %")}</h4>
            <p style={{ marginTop: 0, color: '#64748b' }}>{t("بيتطبق على كل الأقسام. القسم اللي ليه خصم مكتوب في الجدول تحت بياخد خصمه هو")}.</p>
            <input type="number" min={0} max={100} step="0.01" key={`g-${company.id}-${company.discountPct}`} defaultValue={general || ''} placeholder="0" style={{ width: 90 }}
              onBlur={(e) => {
                const n = e.target.value === '' ? 0 : Number(e.target.value);
                if (n !== general) act(() => api.put(`/prices/companies/${company.id}/general-discount`, { pct: n }));
              }} />
          </section>

          <section style={box}>
            <h3 style={{ marginTop: 0 }}>{t("الخصم ونسبة الخدمة الطبية لكل قسم")}</h3>
            <p style={{ marginTop: 0, color: '#64748b' }}>{t("الخانة الفاضية معناها: الخصم هو الخصم العام للشركة، ونسبة الخدمة هي نسبة القسم في قايمة الأسعار (الرقم الباهت). اكتب رقم عشان تغلبهم، واكتب 0 لو عايزها صفر")}.</p>
            <table style={{ width: '100%', textAlign: 'start' }}>
              <thead><tr><th>{t("القسم")}</th><th>{t("خصم %")}</th><th>{t("نسبة الخدمة %")}</th></tr></thead>
              <tbody>
                {categories.map((c) => (
                  <tr key={c.name}>
                    <td>{both(c.name, c.nameEn)}</td>
                    <td>{pct(`d-${companyId}-${c.name}`, rule(c.name)?.discountPct, (p) => api.put(`/prices/companies/${companyId}/discount`, { category: c.name, pct: p }), String(general))}</td>
                    <td>{pct(`f-${companyId}-${c.name}`, rule(c.name)?.feePct, (p) => api.put(`/prices/companies/${companyId}/fee`, { category: c.name, pct: p }), String(Number(listRule(c.name)?.feePct ?? 0)))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {user?.role === 'admin' && <CompanyCopay key={companyId} companyId={companyId} onRules={setCopay} version={copayVersion} />}

          <section style={box}>
            <h3 style={{ marginTop: 0 }}>{t("أسعار القايمة المربوطة")}</h3>
            <p style={{ marginTop: 0, color: '#64748b' }}>{t("الأسعار الفعلية للقايمة (تشمل المحسوب من قايمة تانية). السعر الخاص للشركة بيظهر قدام الخدمة")}.</p>
            <input placeholder={t("بحث بالكود أو الاسم (عربي/English)")} value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 260, marginBottom: 12 }} />{' '}
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">{t("كل الأقسام")}</option>
              {categories.map((c) => <option key={c.name} value={c.name}>{both(c.name, c.nameEn)}</option>)}
            </select>
            {matches.length === 0 ? <p>{t("مفيش خدمات")}</p> : (
              <table style={{ width: '100%', textAlign: 'start' }}>
                <thead><tr><th>{t("الكود")}</th><th>{t("الاسم")}</th><th>{t("القسم")}</th><th>{t("السعر الفعلي")}</th><th>{t("سعر خاص بالشركة")}</th>{isAdmin && <th>{t("تحمّل المريض")}</th>}</tr></thead>
                <tbody>
                  {matches.slice(0, SHOW_MAX).map((s) => {
                    const e = effMap.get(s.id);
                    return (
                      <tr key={s.id}>
                        <td dir="ltr" style={align}>{s.code}</td>
                        <td>{both(s.name, s.nameEn)}</td>
                        <td>{s.category}</td>
                        <td>{e ? e.price : t('مش مسعّرة')} {e?.source === 'derived' && <small style={{ color: '#64748b' }}>{t("محسوب")}</small>}</td>
                        <td>
                          <input type="number" min={0} step="0.01" key={`sp-${companyId}-${s.id}-${specialMap.get(s.id) ?? ''}`} defaultValue={specialMap.get(s.id) ?? ''} placeholder="—" style={{ width: 90 }}
                            onBlur={(ev) => {
                              const old = specialMap.get(s.id);
                              const url = `/prices/companies/${companyId}/service/${s.id}`;
                              if (ev.target.value === '') { if (old != null) act(() => api.delete(url)); }
                              else if (old == null || Number(ev.target.value) !== Number(old)) act(() => api.put(url, { price: Number(ev.target.value) }));
                            }} />
                        </td>
                        {isAdmin && <td>{copayCell(s)}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {matches.length > SHOW_MAX && <p style={{ color: '#64748b' }}>{t("معروض أول")} {SHOW_MAX} {t("من")} {matches.length} — {t("استخدم البحث")}</p>}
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
