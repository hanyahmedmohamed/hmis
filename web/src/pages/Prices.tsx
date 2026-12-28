import { t, useLang, dir } from '../lang';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { both, searchText } from '../names';
import CopayCell from './CopayCell';
import type { Copay } from './CopayCell';

interface List { id: string; name: string; nameEn: string | null; isDefault: boolean; baseListId: string | null; basePct: string }
interface Service { id: string; code: string; name: string; nameEn: string | null; category: string }
interface Priced { id: string; price: string }
interface Effective { serviceId: string; price: number; source: 'own' | 'derived'; fromListId: string }
interface Named { id: string; name: string; price: string }
interface Rule { category: string; basePct: string | null; feePct: string; feeServiceId: string | null }
interface Cat { name: string; nameEn: string | null }
interface PackItem { id: string; packageId: string; serviceId: string | null; description: string; qty: number }

interface ClinicFee { serviceId: string; visitTypeId: string; clinic: string; type: string }

const box = { background: 'white', padding: 20, borderRadius: 12 };

export default function Prices() {
  useLang();
  const { can, user } = useAuth();
  const [copay, setCopay] = useState<Copay[]>([]);
  const [lists, setLists] = useState<List[]>([]);
  const [listId, setListId] = useState('');
  const [services, setServices] = useState<Service[]>([]);
  const [priced, setPriced] = useState<Priced[]>([]);
  const [effective, setEffective] = useState<Effective[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [categories, setCategories] = useState<Cat[]>([]);
  const [drugs, setDrugs] = useState<Named[]>([]);
  const [items, setItems] = useState<Named[]>([]);
  const [packItems, setPackItems] = useState<PackItem[]>([]);
  const [packId, setPackId] = useState('');
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [onlyPriced, setOnlyPriced] = useState(false);
  const [msg, setMsg] = useState('');
  const [clinicFees, setClinicFees] = useState<ClinicFee[]>([]);
  const [typeId, setTypeId] = useState('');

  async function load(id = listId) {
    try {
      const p = await api.get('/prices', { params: { listId: id || undefined } });
      const cur: string = p.data.current ?? '';
      setLists(p.data.lists); setListId(cur); setDrugs(p.data.drugs); setItems(p.data.items); setPackItems(p.data.pkgItems ?? []);
      const [s, c] = await Promise.all([api.get('/catalog'), api.get('/categories')]);
      setServices(s.data); setCategories(c.data);
      const cf: ClinicFee[] = (await api.get('/prices/clinic-fees')).data;
      setClinicFees(cf);
      setTypeId((old) => old || (cf.find((x) => x.type === 'كشف') ?? cf[0])?.visitTypeId || '');
      if (cur) {
        const [pr, ru, ef] = await Promise.all([api.get(`/catalog/list/${cur}`), api.get(`/list-rules/${cur}`), api.get(`/list-base/${cur}/effective`)]);
        setPriced(pr.data); setRules(ru.data); setEffective(ef.data);
        setCopay((await api.get(`/list-base/${cur}/copay`)).data);
      }
    } catch {
      setMsg(t('تعذّر التحميل (محتاج صلاحية قايمة الأسعار)'));
    }
  }
  useEffect(() => { load(''); }, []);

  async function act(fn: () => Promise<unknown>, ok = t('تم الحفظ')) {
    setMsg('');
    try {
      await fn();
      setMsg(ok);
      await load();
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      setMsg(Array.isArray(m) ? m.join(' - ') : (m ?? t('حصل خطأ')));
    }
  }

  const fd = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return [e.currentTarget, new FormData(e.currentTarget)] as const; };

  function addList(e: FormEvent<HTMLFormElement>) {
    const [form, f] = fd(e);
    const copyFrom = String(f.get('copyFrom'));
    const nameEn = String(f.get('nameEn')).trim();
    act(async () => {
      const r = await api.post('/prices/lists', { name: String(f.get('name')) });
      if (nameEn) await api.put(`/names/list/${r.data.id}`, { nameEn });
      if (copyFrom) await api.post(`/prices/lists/${r.data.id}/copy`, { listId: copyFrom });
      form.reset();
      await load(r.data.id);
    });
  }

  function importPrices(e: FormEvent<HTMLFormElement>) {
    const [form, f] = fd(e);
    const rows = String(f.get('text')).split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
      const parts = line.split(/[,\t;]/).map((p) => p.trim());
      return { code: parts[0], price: Number(parts[parts.length - 1]) };
    });
    if (rows.some((r) => !r.code || Number.isNaN(r.price))) { setMsg(t('فيه سطر ناقص أو سعره مش رقم')); return; }
    act(async () => { await api.post(`/list-rules/${listId}/prices`, { rows }); form.reset(); }, t('تم تسعير الخدمات'));
  }

  const ownMap = new Map(priced.map((p) => [p.id, p]));
  const effMap = new Map(effective.map((e) => [e.serviceId, e]));
  const ruleOf = (cat: string) => rules.find((r) => r.category === cat);
  const catEn = (name: string) => categories.find((c) => c.name === name)?.nameEn;
  const saveRule = (cat: string, patch: Partial<{ basePct: number | null; feePct: number; feeServiceId: string | null }>) => {
    const r = ruleOf(cat);
    act(() => api.put(`/list-rules/${listId}`, { category: cat, basePct: r?.basePct == null ? null : Number(r.basePct), feePct: Number(r?.feePct ?? 0), feeServiceId: r?.feeServiceId ?? null, ...patch }));
  };

  const priceInput = (key: string, price: string, send: (p: number) => Promise<unknown>, ph = t('مش مسعّرة')) => (
    <input type="number" min={0} step="0.01" key={`${key}-${price}-${listId}`} defaultValue={price} placeholder={ph} style={{ width: 100 }}
      onBlur={(e) => { if (e.target.value !== '' && Number(e.target.value) !== Number(price)) act(() => send(Number(e.target.value))); }} />
  );
  const pct = (key: string, value: string | undefined, send: (p: number) => void) => (
    <input type="number" min={0} max={100} step="0.01" key={`${key}-${value}-${listId}`} defaultValue={value && Number(value) !== 0 ? value : ''} placeholder="0" style={{ width: 80 }}
      onBlur={(e) => { const n = e.target.value === '' ? 0 : Number(e.target.value); if (n !== Number(value ?? 0)) send(n); }} />
  );
  const buildPct = (cat: string, general: number) => {
    const value = ruleOf(cat)?.basePct ?? null;
    return (
      <input type="number" min={-99.99} max={1000} step="0.01" key={`b-${cat}-${value}-${listId}`} defaultValue={value ?? ''} placeholder={String(general)} style={{ width: 80 }}
        onBlur={(e) => {
          const n = e.target.value === '' ? null : Number(e.target.value);
          if (n !== (value == null ? null : Number(value))) saveRule(cat, { basePct: n });
        }} />
    );
  };

  if (!can('prices.manage')) return <div dir={dir()} style={{ padding: 24 }}><Link to="/">{t("الرئيسية")}</Link><p>{t("مفيش صلاحية لقوائم الأسعار")}</p></div>;

  const shown = services.filter((s) => (!filter || s.category === filter) && (!onlyPriced || effMap.has(s.id)) && (!search || searchText(s.code, s.name, s.nameEn).includes(search.toLowerCase())));
  const current = lists.find((l) => l.id === listId);
  const currentName = current ? both(current.name, current.nameEn) : '';
  const derived = !!current?.baseListId;
  const general = Number(current?.basePct ?? 0) || 0;
  const visitTypes = [...new Map(clinicFees.map((c) => [c.visitTypeId, c.type]))];
  const applyAll = (price: number) => {
    if (!window.confirm(`${t('تطبيق السعر')} ${price} ${t('على كل العيادات؟ الأسعار المكتوبة هتتغير')}`)) return;
    act(() => api.put(`/prices/clinic-fees/${listId}`, { visitTypeId: typeId, price }), t('تم التطبيق على كل العيادات'));
  };
  const catOptions = categories.map((c) => <option key={c.name} value={c.name}>{both(c.name, c.nameEn)}</option>);

  return (
    <div className="page" dir={dir()}>
      <header className="page-top">
        <h1>{t("قوائم الأسعار")}</h1>
        <nav>
          <Link to="/">{t("الرئيسية")}</Link>
          <Link to="/catalog">{t("دليل الخدمات")}</Link>
          <Link to="/companies">{t("الشركات")}</Link>
        </nav>
      </header>
      {msg && <p style={{ margin: 0 }}>{msg}</p>}

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>{t("اختار القايمة")}</h3>
        <select value={listId} onChange={(e) => load(e.target.value)}>
          {lists.map((l) => <option key={l.id} value={l.id}>{both(l.name, l.nameEn)}{l.isDefault ? t(' (أساسية)') : ''}</option>)}
        </select>
        {current && (
          <form key={current.id + (current.nameEn ?? '') + current.name} onSubmit={(e) => { const [, f] = fd(e); act(() => api.put(`/names/list/${current.id}`, { name: String(f.get('name')), nameEn: String(f.get('nameEn')) })); }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <input name="name" defaultValue={current.name} required minLength={2} />
            <input name="nameEn" defaultValue={current.nameEn ?? ''} dir="ltr" placeholder="English name" />
            <button>{t("حفظ الأسماء")}</button>
          </form>
        )}
        <h4>{t("قايمة جديدة")}</h4>
        <form onSubmit={addList} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input name="name" placeholder={t("الاسم بالعربي")} required minLength={2} />
          <input name="nameEn" placeholder="English name" dir="ltr" />
          <select name="copyFrom"><option value="">{t("قايمة فاضية")}</option>{lists.map((l) => <option key={l.id} value={l.id}>{t("نسخ أسعار")} {both(l.name, l.nameEn)}</option>)}</select>
          <button>{t("إنشاء")}</button>
        </form>
      </section>

      {current && (
        <section style={box}>
          <h3 style={{ marginTop: 0 }}>{t("قايمة مبنية على قايمة")}</h3>
          <p style={{ marginTop: 0, color: '#64748b' }}>{t("النسبة العامة بتتطبق على كل الأقسام. في جدول الأقسام تحت تقدر تكتب نسبة مختلفة لقسم معين مثل أشعة -50، والقسم الفاضي ياخد العامة. الخدمة اللي ليها سعر مكتوب بتاخده زي ما هو. موجب للزيادة وسالب للخصم")}</p>
          <form key={current.id + (current.baseListId ?? '') + current.basePct}
            onSubmit={(e) => { const [, f] = fd(e); const base = String(f.get('baseListId')); act(() => api.put(`/list-base/${current.id}`, { baseListId: base || null, basePct: Number(f.get('basePct') || 0) })); }}
            style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select name="baseListId" defaultValue={current.baseListId ?? ''}>
              <option value="">{t("قايمة مستقلة")}</option>
              {lists.filter((l) => l.id !== current.id).map((l) => <option key={l.id} value={l.id}>{both(l.name, l.nameEn)}</option>)}
            </select>
            <label>{t("زيادة أو خصم %")} <input name="basePct" type="number" step="0.01" min={-99.99} max={1000} defaultValue={Number(current.basePct) || ''} placeholder="0" style={{ width: 90 }} /></label>
            <button>{t("حفظ")}</button>
          </form>
        </section>
      )}

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>{t("الأقسام في")} {currentName}: {t("نسبة البناء ونسبة خدمة طبية")}</h3>
        <table style={{ width: '100%', textAlign: 'start' }}>
          <thead><tr><th>{t("القسم")}</th>{derived && <th>{t("نسبة البناء %")}</th>}<th>{t("نسبة الخدمة %")}</th><th>{t("الخدمة الطبية (بتظهر سطر لوحدها)")}</th></tr></thead>
          <tbody>
            {categories.map((c) => (
              <tr key={c.name}>
                <td>{both(c.name, c.nameEn)}</td>
                {derived && <td>{buildPct(c.name, general)}</td>}
                <td>{pct(`f-${c.name}`, ruleOf(c.name)?.feePct, (n) => saveRule(c.name, { feePct: n }))}</td>
                <td>
                  <select value={ruleOf(c.name)?.feeServiceId ?? ''} onChange={(e) => saveRule(c.name, { feeServiceId: e.target.value || null })}>
                    <option value="">—</option>
                    {services.map((s) => <option key={s.id} value={s.id}>{s.code} - {both(s.name, s.nameEn)}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>{t("أسعار العيادات")}: {currentName}</h3>
        <p style={{ marginTop: 0, color: '#64748b' }}>{t("اكتب سعر العيادة، وبعدين دوس «طبّق على الكل» عشان ينزل على باقي العيادات")}</p>
        <select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
          {visitTypes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <table style={{ width: '100%', textAlign: 'start', marginTop: 8 }}>
          <thead><tr><th>{t("العيادة")}</th><th>{t("السعر الفعلي")}</th><th>{t("سعر خاص بالقايمة")}</th><th></th></tr></thead>
          <tbody>
            {clinicFees.filter((c) => c.visitTypeId === typeId).map((c) => {
              const own = ownMap.get(c.serviceId);
              const e = effMap.get(c.serviceId);
              return (
                <tr key={c.serviceId}>
                  <td>{c.clinic}</td>
                  <td>{e ? e.price : t('مش مسعّرة')}</td>
                  <td>{priceInput(c.serviceId, own?.price ?? '', (n) => api.put(`/catalog/list/${listId}/${c.serviceId}`, { price: n }))}</td>
                  <td><button disabled={!e} onClick={() => applyAll(e!.price)}>{t("طبّق على الكل")}</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {clinicFees.length === 0 && <p>{t("مفيش خدمات عيادات (ضيف عيادة من شاشة العيادات)")}</p>}
      </section>

      <details style={box}>
        <summary>{t("لصق أسعار من إكسل (بالكود)")}</summary>
        <p style={{ color: '#64748b' }}>{t("كل سطر: الكود، السعر. الكود لازم يكون موجود في دليل الخدمات. مثال")}: <span dir="ltr">LR90, 450</span></p>
        <form onSubmit={importPrices}>
          <textarea name="text" rows={6} style={{ width: '100%', boxSizing: 'border-box' }} placeholder="LR90, 450" required />
          <button>{t("تسعير")}</button>
        </form>
      </details>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>{t("أسعار الخدمات")}: {currentName}</h3>
        <p style={{ marginTop: 0, color: '#64748b' }}>{t("اكتب سعر قدام الخدمة عشان يبقى لها سعر خاص في القايمة دي. لو القايمة مبنية على قايمة تانية، الخدمات من غير سعر بتتحسب تلقائي. الخدمات الجديدة بتتعمل من دليل الخدمات")}</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <input placeholder={t("بحث بالكود أو الاسم (عربي/English)")} value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 260 }} />
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">{t("كل الأقسام")}</option>
            {catOptions}
          </select>
          <label><input type="checkbox" checked={onlyPriced} onChange={(e) => setOnlyPriced(e.target.checked)} /> {t("المسعّرة بس")}</label>
        </div>
        <table style={{ width: '100%', textAlign: 'start' }}>
          <thead><tr><th>{t("الكود")}</th><th>{t("الاسم")}</th><th>English</th><th>{t("القسم")}</th><th>{t("السعر الفعلي")}</th><th>{t("سعر خاص بالقايمة")}</th>{user?.role === 'admin' && <th>{t("تحمّل المريض")}</th>}<th></th></tr></thead>
          <tbody>
            {shown.map((s) => {
              const p = ownMap.get(s.id);
              const e = effMap.get(s.id);
              return (
                <tr key={s.id}>
                  <td dir="ltr" style={{ textAlign: dir() === 'rtl' ? 'right' : 'left' }}>{s.code}</td><td>{s.name}</td><td dir="ltr" style={{ textAlign: dir() === 'rtl' ? 'right' : 'left' }}>{s.nameEn ?? '—'}</td>
                  <td>{both(s.category, catEn(s.category))}</td>
                  <td>{e ? e.price : '—'} {e?.source === 'derived' && <small style={{ color: '#64748b' }}>{t("محسوب")}</small>}</td>
                  <td>{priceInput(s.id, p?.price ?? '', (n) => api.put(`/catalog/list/${listId}/${s.id}`, { price: n }), e ? t('محسوب') : t('مش مسعّرة'))}</td>
                  {user?.role === 'admin' && (() => {
                    const c = copay.find((x) => x.serviceId === s.id);
                    const url = `/list-base/${listId}/copay/${s.id}`;
                    return <td><CopayCell key={`${listId}-${s.id}-${c?.type}-${c?.value}`} current={c} onSave={(n) => act(() => (n ? api.put(url, n) : api.delete(url)))} /></td>;
                  })()}
                  <td>{p && <button onClick={() => act(() => api.delete(`/catalog/list/${listId}/${s.id}`))}>{t("شيل من القايمة")}</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shown.length === 0 && <p>{t("مفيش خدمات (ضيفها من دليل الخدمات)")}</p>}
      </section>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>{t("محتويات الباكدجات")}</h3>
        <p style={{ marginTop: 0, color: '#64748b' }}>{t("الباكدج بيتحمل بسعره، والخدمات اللي جواه بتتخصم تلقائي لو اتحملت على نفس المريض في نفس الزيارة أو الدخول.")}</p>
        <select value={packId} onChange={(e) => setPackId(e.target.value)}>
          <option value="">{t("اختار الباكدج")}</option>
          {services.filter((s) => s.category === 'باكدجات').map((s) => <option key={s.id} value={s.id}>{s.code} - {both(s.name, s.nameEn)}</option>)}
        </select>
        {packId && (
          <>
            <ul>
              {packItems.filter((i) => i.packageId === packId).map((i) => (
                <li key={i.id}>
                  {i.description} × {i.qty} {!i.serviceId && <small style={{ color: '#b91c1c' }}>{t("(نص قديم، مش بيتخصم)")}</small>}{' '}
                  <button onClick={() => act(() => api.delete(`/prices/packages/items/${i.id}`))}>{t("حذف")}</button>
                </li>
              ))}
            </ul>
            <form onSubmit={(e) => { const [form, f] = fd(e); act(async () => { await api.post(`/prices/packages/${packId}/items`, { serviceId: String(f.get('serviceId')), qty: Number(f.get('qty')) }); form.reset(); }); }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select name="serviceId" required>
                <option value="">{t("خدمة داخل الباكدج...")}</option>
                {services.filter((s) => !['باكدجات', 'أدوية', 'مستلزمات'].includes(s.category)).map((s) => <option key={s.id} value={s.id}>{s.code} - {both(s.name, s.nameEn)}</option>)}
              </select>
              <input name="qty" type="number" min={1} max={1000} defaultValue={1} required style={{ width: 80 }} />
              <button>{t("إضافة")}</button>
            </form>
          </>
        )}
      </section>

      <details style={box}>
        <summary>{t("أسعار الأدوية والمستلزمات (من المخازن)")}</summary>
        <table style={{ width: '100%', textAlign: 'start', marginTop: 12 }}>
          <thead><tr><th>{t("الدواء")}</th><th>{t("سعر البيع")}</th></tr></thead>
          <tbody>{drugs.map((d) => <tr key={d.id}><td>{d.name}</td><td>{priceInput(d.id, d.price, (n) => api.put(`/prices/drug/${d.id}`, { price: n }))}</td></tr>)}</tbody>
        </table>
        <table style={{ width: '100%', textAlign: 'start', marginTop: 12 }}>
          <thead><tr><th>{t("المستلزم")}</th><th>{t("سعر البيع")}</th></tr></thead>
          <tbody>{items.map((d) => <tr key={d.id}><td>{d.name}</td><td>{priceInput(d.id, d.price, (n) => api.put(`/prices/item/${d.id}`, { price: n }))}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}

