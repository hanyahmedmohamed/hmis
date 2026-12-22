import { t, useLang, dir } from '../lang';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { both, searchText } from '../names';

interface Service { id: string; code: string; name: string; nameEn: string | null; category: string }
interface Cat { name: string; nameEn: string | null }

const box = { background: 'white', padding: 20, borderRadius: 12 };

export default function Catalog() {
  useLang();
  const { can } = useAuth();
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<Cat[]>([]);
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editId, setEditId] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    try {
      const [s, c] = await Promise.all([api.get('/catalog'), api.get('/categories')]);
      setServices(s.data); setCategories(c.data);
    } catch {
      setMsg(t('تعذّر التحميل'));
    }
  }
  useEffect(() => { load(); }, []);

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

  // كل سطر: الكود، الاسم العربي، الاسم الإنجليزي (اختياري). لو جاي من إكسل بيتفصل بالتاب
  function parseRows(text: string) {
    return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
      const parts = line.split(line.includes('\t') ? '\t' : /[,;]/).map((p) => p.trim());
      return { code: parts[0], name: parts[1], nameEn: parts[2] || undefined };
    });
  }

  const catOptions = categories.map((c) => <option key={c.name} value={c.name}>{both(c.name, c.nameEn)}</option>);

  if (!can('prices.manage')) return <div dir={dir()} style={{ padding: 24 }}><Link to="/">{t("الرئيسية")}</Link><p>{t("مفيش صلاحية")}</p></div>;

  const shown = services.filter((s) => (!filter || s.category === filter) && (!search || searchText(s.code, s.name, s.nameEn).includes(search.toLowerCase())));

  return (
    <div dir={dir()} style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a', padding: 24, display: 'grid', gap: 20, alignContent: 'start' }}>
      <div><Link to="/">{t("الرئيسية")}</Link> | <Link to="/prices">{t("قوائم الأسعار")}</Link> | <Link to="/companies">{t("الشركات")}</Link> | <Link to="/categories">{t("الأقسام")}</Link></div>
      <h2 style={{ margin: 0 }}>{t("دليل الخدمات")}</h2>
      <p style={{ margin: 0, color: '#64748b' }}>{t("هنا بتعرّف الخدمات بس (كود + اسم عربي + اسم إنجليزي + قسم). الأسعار والربط من قوائم الأسعار والشركات")}.</p>
      {msg && <p style={{ margin: 0 }}>{msg}</p>}

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>{t("خدمة جديدة")}</h3>
        <form onSubmit={(e) => { const [form, f] = fd(e); act(async () => { await api.post('/catalog', { code: String(f.get('code')), name: String(f.get('name')), nameEn: String(f.get('nameEn')), category: String(f.get('category')) }); form.reset(); }); }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input name="code" placeholder={t("الكود (LR90)")} dir="ltr" required style={{ width: 120 }} />
          <input name="name" placeholder={t("الاسم بالعربي")} required minLength={2} />
          <input name="nameEn" placeholder="English name" dir="ltr" />
          <select name="category">{catOptions}</select>
          <button>{t("إضافة")}</button>
        </form>
      </section>

      <details style={box}>
        <summary>{t("لصق قايمة خدمات (من إكسل)")}</summary>
        <p style={{ color: '#64748b' }}>{t("كل سطر: الكود، الاسم العربي، الاسم الإنجليزي (اختياري). انسخ الأعمدة من إكسل والصقها. لو معاك اسم واحد بس اكتبه في العربي. مثال")}: <span dir="ltr">LR90, Anti MOG, Anti MOG</span></p>
        <form onSubmit={(e) => {
          const [form, f] = fd(e);
          const rows = parseRows(String(f.get('text')));
          if (rows.some((r) => !r.code || !r.name)) { setMsg(t('فيه سطر ناقص (الكود والاسم العربي مطلوبين)')); return; }
          act(async () => { await api.post('/catalog/import', { category: String(f.get('category')), rows }); form.reset(); }, t('تم استيراد الخدمات'));
        }}>
          <div style={{ marginBottom: 8 }}>
            <select name="category">{catOptions}</select>
          </div>
          <textarea name="text" rows={6} style={{ width: '100%', boxSizing: 'border-box' }} placeholder={t("LR90, أنتي إم أو جي, Anti MOG")} required />
          <button>{t("استيراد")}</button>
        </form>
      </details>

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>{t("الخدمات")} ({shown.length})</h3>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <input placeholder={t("بحث بالكود أو الاسم (عربي/English)")} value={search} onChange={(e) => setSearch(e.target.value)} style={{ width: 260 }} />
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">{t("كل الأقسام")}</option>
            {catOptions}
          </select>
        </div>
        <table style={{ width: '100%', textAlign: 'start' }}>
          <thead><tr><th>{t("الكود")}</th><th>{t("الاسم")}</th><th>English</th><th>{t("القسم")}</th><th></th></tr></thead>
          <tbody>
            {shown.map((s) => editId === s.id ? (
              <tr key={s.id}>
                <td colSpan={5}>
                  <form onSubmit={(e) => { const [, f] = fd(e); act(async () => { await api.put(`/catalog/${s.id}`, { code: String(f.get('code')), name: String(f.get('name')), nameEn: String(f.get('nameEn')), category: String(f.get('category')) }); setEditId(''); }); }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input name="code" defaultValue={s.code} dir="ltr" required style={{ width: 120 }} />
                    <input name="name" defaultValue={s.name} required minLength={2} />
                    <input name="nameEn" defaultValue={s.nameEn ?? ''} dir="ltr" placeholder="English name" />
                    <select name="category" defaultValue={s.category}>{catOptions}</select>
                    <button>{t("حفظ")}</button>
                    <button type="button" onClick={() => setEditId('')}>{t("إلغاء")}</button>
                    <button type="button" onClick={() => { if (confirm(t('حذف الخدمة من كل القوائم؟'))) act(async () => { await api.delete(`/catalog/${s.id}`); setEditId(''); }); }}>{t("حذف")}</button>
                  </form>
                </td>
              </tr>
            ) : (
              <tr key={s.id}>
                <td dir="ltr" style={{ textAlign: dir() === 'rtl' ? 'right' : 'left' }}>{s.code}</td><td>{s.name}</td><td dir="ltr" style={{ textAlign: dir() === 'rtl' ? 'right' : 'left' }}>{s.nameEn ?? '—'}</td>
                <td>{both(s.category, categories.find((c) => c.name === s.category)?.nameEn)}</td>
                <td><button onClick={() => setEditId(s.id)}>{t("تعديل")}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p>{t("مفيش خدمات")}</p>}
      </section>
    </div>
  );
}

