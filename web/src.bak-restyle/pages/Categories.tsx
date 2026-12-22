import { t, useLang, dir } from '../lang';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Category { id: string; name: string; nameEn: string | null; count: number }

const box = { background: 'white', padding: 20, borderRadius: 12 };

export default function Categories() {
  useLang();
  const { can } = useAuth();
  const [cats, setCats] = useState<Category[]>([]);
  const [editId, setEditId] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    try {
      setCats((await api.get('/categories')).data);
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

  if (!can('prices.manage')) return <div dir={dir()} style={{ padding: 24 }}><Link to="/">{t("الرئيسية")}</Link><p>{t("مفيش صلاحية")}</p></div>;

  return (
    <div dir={dir()} style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a', padding: 24, display: 'grid', gap: 20, alignContent: 'start' }}>
      <div><Link to="/">{t("الرئيسية")}</Link> | <Link to="/catalog">{t("دليل الخدمات")}</Link> | <Link to="/prices">{t("قوائم الأسعار")}</Link> | <Link to="/companies">{t("الشركات")}</Link></div>
      <h2 style={{ margin: 0 }}>{t("الأقسام")}</h2>
      <p style={{ margin: 0, color: '#64748b' }}>{t("هنا أسماء الأقسام بس (عربي وإنجليزي). الخصم ونسبة الخدمة الطبية بتتظبط من قوائم الأسعار والشركات")}.</p>
      {msg && <p style={{ margin: 0 }}>{msg}</p>}

      <section style={box}>
        <h3 style={{ marginTop: 0 }}>{t("قسم جديد")}</h3>
        <form onSubmit={(e) => { const [form, f] = fd(e); act(async () => { await api.post('/categories', { name: String(f.get('name')), nameEn: String(f.get('nameEn')) }); form.reset(); }); }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input name="name" placeholder={t("الاسم بالعربي")} required minLength={2} />
          <input name="nameEn" placeholder="English name" dir="ltr" />
          <button>{t("إضافة")}</button>
        </form>
      </section>

      <section style={box}>
        <table style={{ width: '100%', textAlign: 'start' }}>
          <thead><tr><th>{t("القسم")}</th><th>English</th><th>{t("عدد الخدمات")}</th><th></th></tr></thead>
          <tbody>
            {cats.map((c) => editId === c.id ? (
              <tr key={c.id}>
                <td colSpan={4}>
                  <form onSubmit={(e) => { const [, f] = fd(e); act(async () => { await api.put(`/categories/${c.id}`, { name: String(f.get('name')), nameEn: String(f.get('nameEn')) }); setEditId(''); }); }} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input name="name" defaultValue={c.name} required minLength={2} />
                    <input name="nameEn" defaultValue={c.nameEn ?? ''} dir="ltr" placeholder="English name" />
                    <button>{t("حفظ")}</button>
                    <button type="button" onClick={() => setEditId('')}>{t("إلغاء")}</button>
                    <button type="button" onClick={() => { if (confirm(t('حذف القسم؟'))) act(async () => { await api.delete(`/categories/${c.id}`); setEditId(''); }); }}>{t("حذف")}</button>
                  </form>
                </td>
              </tr>
            ) : (
              <tr key={c.id}><td>{c.name}</td><td dir="ltr" style={{ textAlign: dir() === 'rtl' ? 'right' : 'left' }}>{c.nameEn ?? '—'}</td><td>{c.count}</td><td><button onClick={() => setEditId(c.id)}>{t("تعديل")}</button></td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

