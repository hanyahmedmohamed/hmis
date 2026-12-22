import { t, useLang, dir } from '../lang';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { both, searchText } from '../names';
import './Catalog.css';

interface Service { id: string; code: string; name: string; nameEn: string | null; category: string }
interface Cat { name: string; nameEn: string | null }
type Panel = '' | 'add' | 'import';
type ImportRow = { n: number; raw: string; code: string; name: string; nameEn?: string };

// نفس شرط الـ API: حروف إنجليزي وأرقام وـ - _ . بس، 30 حرف بالكتير
const CODE_RE = /^[A-Za-z0-9\-_.]{1,30}$/;
const IMPORT_CHUNK = 500; // الحد الأقصى للـ API في الطلب الواحد
// إكسل بيحط علامات تنصيص حوالين الخلية لو فيها فاصلة أو علامة تنصيص
const cell = (v: string) => v.trim().replace(/^"([\s\S]*)"$/, '$1').replace(/""/g, '"').trim();
type Note = { text: string; kind: 'ok' | 'err' };

export default function Catalog() {
  useLang();
  const { can } = useAuth();
  const [services, setServices] = useState<Service[]>([]);
  const [categories, setCategories] = useState<Cat[]>([]);
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editId, setEditId] = useState('');
  const [panel, setPanel] = useState<Panel>('');
  const [note, setNote] = useState<Note | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  const say = (text: string, kind: Note['kind'] = 'ok') => setNote({ text, kind });

  async function load() {
    try {
      const [s, c] = await Promise.all([api.get('/catalog'), api.get('/categories')]);
      setServices(s.data); setCategories(c.data);
    } catch {
      say(t('تعذّر التحميل'), 'err');
    }
  }
  useEffect(() => { load(); }, []);

  async function act(fn: () => Promise<unknown>, ok = t('تم الحفظ')) {
    setNote(null);
    try {
      await fn();
      say(ok);
      await load();
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      say(Array.isArray(m) ? m.join(' - ') : (m ?? t('حصل خطأ')), 'err');
    }
  }

  const fd = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return [e.currentTarget, new FormData(e.currentTarget)] as const; };

  // كل سطر: الكود، الاسم العربي، الاسم الإنجليزي (اختياري). من إكسل بيتفصل بالتاب، ويدوي بفاصلة أو ;
  // الخلايا الفاضية بتتشال، فأعمدة فاضية في النص أو أول السطر مش بتبوّظ الترتيب
  function parseRows(text: string): ImportRow[] {
    const rows: ImportRow[] = [];
    text.split(/\r?\n/).forEach((raw, i) => {
      if (!raw.trim()) return;
      let parts: string[];
      if (raw.includes('\t')) parts = raw.split('\t');
      else if (/[,;،]/.test(raw)) parts = raw.split(/[,;،]/);
      else {
        const m = raw.trim().match(/^(\S+)\s+(.+)$/); // "LR90 Anti MOG" في خلية واحدة
        parts = m ? [m[1], m[2]] : [raw];
      }
      const [code = '', name = '', nameEn = ''] = parts.map(cell).filter(Boolean);
      rows.push({ n: i + 1, raw: raw.trim(), code, name, nameEn: nameEn || undefined });
    });
    // أول سطر عناوين أعمدة (كود غير صالح وتحته كود صالح): بيتخطى
    if (rows.length > 1 && !CODE_RE.test(rows[0].code) && CODE_RE.test(rows[1].code)) rows.shift();
    return rows;
  }

  const togglePanel = (p: Panel) => setPanel((cur) => (cur === p ? '' : p));

  const catOptions = categories.map((c) => <option key={c.name} value={c.name}>{both(c.name, c.nameEn)}</option>);

  if (!can('prices.manage')) {
    return (
      <div className="cat" dir={dir()}>
        <div className="cat-main"><Link to="/">{t('الرئيسية')}</Link><p>{t('مفيش صلاحية')}</p></div>
      </div>
    );
  }

  const shown = services.filter((s) => (!filter || s.category === filter) && (!search || searchText(s.code, s.name, s.nameEn).includes(search.toLowerCase())));

  return (
    <div className="cat" dir={dir()}>
      <header className="cat-top">
        <h1 className="cat-title">{t('دليل الخدمات')}</h1>
        <nav className="cat-nav">
          <Link to="/">{t('الرئيسية')}</Link>
          <Link to="/prices">{t('قوائم الأسعار')}</Link>
          <Link to="/companies">{t('الشركات')}</Link>
          <Link to="/categories">{t('الأقسام')}</Link>
        </nav>
      </header>

      <main className="cat-main">
        <p className="cat-intro">{t('هنا بتعرّف الخدمات بس (كود + اسم عربي + اسم إنجليزي + قسم). الأسعار والربط من قوائم الأسعار والشركات')}.</p>

        {note && (
          <div className={`cat-msg ${note.kind === 'ok' ? 'is-ok' : 'is-err'}`} role="status" aria-live="polite">
            <span className="cat-msg-text">{note.text}</span>
            <button type="button" aria-label={t('إلغاء')} onClick={() => setNote(null)}>×</button>
          </div>
        )}

        <section className="cat-card">
          <div className="cat-head">
            <h2 className="cat-h2">
              {t('الخدمات')}
              <span className="cat-count">
                <bdi>{shown.length}{shown.length !== services.length ? ` / ${services.length}` : ''}</bdi>
              </span>
            </h2>
            <div className="cat-head-actions">
              <button type="button" className={`cat-btn${panel === 'import' ? ' is-on' : ''}`} aria-expanded={panel === 'import'} onClick={() => togglePanel('import')}>
                {t('لصق قايمة خدمات (من إكسل)')}
              </button>
              <button type="button" className={`cat-btn primary`} aria-expanded={panel === 'add'} onClick={() => { togglePanel('add'); setTimeout(() => codeRef.current?.focus(), 0); }}>
                {t('خدمة جديدة')}
              </button>
            </div>
          </div>

          {panel === 'add' && (
            <div className="cat-panel">
              <form
                className="cat-grid"
                onSubmit={(e) => {
                  const [form, f] = fd(e);
                  act(async () => {
                    await api.post('/catalog', { code: String(f.get('code')), name: String(f.get('name')), nameEn: String(f.get('nameEn')), category: String(f.get('category')) });
                    form.reset();
                    codeRef.current?.focus();
                  });
                }}
              >
                <label className="cat-field"><span>{t('الكود')}</span><input ref={codeRef} name="code" placeholder="LR90" dir="ltr" required /></label>
                <label className="cat-field"><span>{t('الاسم بالعربي')}</span><input name="name" required minLength={2} /></label>
                <label className="cat-field"><span>English name</span><input name="nameEn" dir="ltr" /></label>
                <label className="cat-field"><span>{t('القسم')}</span><select name="category">{catOptions}</select></label>
                <button className="cat-btn primary">{t('إضافة')}</button>
              </form>
            </div>
          )}

          {panel === 'import' && (
            <div className="cat-panel">
              <p className="cat-hint">
                {t('كل سطر: الكود، الاسم العربي، الاسم الإنجليزي (اختياري). انسخ الأعمدة من إكسل والصقها. لو معاك اسم واحد بس اكتبه في العربي. مثال')}:{' '}
                <span className="cat-code" dir="ltr">LR90, Anti MOG, Anti MOG</span>
              </p>
              <form
                className="cat-import-row"
                onSubmit={(e) => {
                  const [form, f] = fd(e);
                  const rows = parseRows(String(f.get('text')));
                  const category = String(f.get('category'));
                  const bad = rows.filter((r) => !CODE_RE.test(r.code) || r.name.length < 2);
                  if (rows.length === 0 || bad.length > 0) {
                    const lines = bad.slice(0, 5).map((r) => `#${r.n}: ${r.raw.slice(0, 50)}`);
                    if (bad.length > 5) lines.push(`… +${bad.length - 5}`);
                    say([t('فيه سطر ناقص (الكود والاسم العربي مطلوبين)'), ...lines].join('\n'), 'err');
                    return;
                  }
                  act(async () => {
                    const payload = rows.map(({ code, name, nameEn }) => ({ code, name, nameEn }));
                    for (let i = 0; i < payload.length; i += IMPORT_CHUNK) {
                      await api.post('/catalog/import', { category, rows: payload.slice(i, i + IMPORT_CHUNK) });
                    }
                    form.reset();
                    setPanel('');
                  }, `${t('تم استيراد الخدمات')} (${rows.length})`);
                }}
              >
                <label className="cat-field"><span>{t('القسم')}</span><select name="category">{catOptions}</select></label>
                <textarea name="text" rows={6} placeholder={t('LR90, أنتي إم أو جي, Anti MOG')} required />
                <div className="cat-actions"><button className="cat-btn primary">{t('استيراد')}</button></div>
              </form>
            </div>
          )}

          <div className="cat-filters">
            <input className="cat-search" type="search" placeholder={t('بحث بالكود أو الاسم (عربي/English)')} aria-label={t('بحث بالكود أو الاسم (عربي/English)')} value={search} onChange={(e) => setSearch(e.target.value)} />
            <select aria-label={t('القسم')} value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">{t('كل الأقسام')}</option>
              {catOptions}
            </select>
          </div>

          <div className="cat-scroll">
            <table>
              <thead>
                <tr><th>{t('الكود')}</th><th>{t('الاسم')}</th><th>English</th><th>{t('القسم')}</th><th></th></tr>
              </thead>
              <tbody>
                {shown.map((s) => editId === s.id ? (
                  <tr key={s.id} className="is-editing">
                    <td colSpan={5}>
                      <form
                        className="cat-grid is-edit"
                        onSubmit={(e) => {
                          const [, f] = fd(e);
                          act(async () => {
                            await api.put(`/catalog/${s.id}`, { code: String(f.get('code')), name: String(f.get('name')), nameEn: String(f.get('nameEn')), category: String(f.get('category')) });
                            setEditId('');
                          });
                        }}
                      >
                        <label className="cat-field"><span>{t('الكود')}</span><input name="code" defaultValue={s.code} dir="ltr" required /></label>
                        <label className="cat-field"><span>{t('الاسم بالعربي')}</span><input name="name" defaultValue={s.name} required minLength={2} /></label>
                        <label className="cat-field"><span>English name</span><input name="nameEn" defaultValue={s.nameEn ?? ''} dir="ltr" /></label>
                        <label className="cat-field"><span>{t('القسم')}</span><select name="category" defaultValue={s.category}>{catOptions}</select></label>
                        <div className="cat-actions">
                          <button className="cat-btn primary">{t('حفظ')}</button>
                          <button type="button" className="cat-btn" onClick={() => setEditId('')}>{t('إلغاء')}</button>
                          <button
                            type="button"
                            className="cat-btn danger push"
                            onClick={() => { if (confirm(t('حذف الخدمة من كل القوائم؟'))) act(async () => { await api.delete(`/catalog/${s.id}`); setEditId(''); }); }}
                          >
                            {t('حذف')}
                          </button>
                        </div>
                      </form>
                    </td>
                  </tr>
                ) : (
                  <tr key={s.id}>
                    <td className="cat-ltr"><span className="cat-code">{s.code}</span></td>
                    <td>{s.name}</td>
                    <td className="cat-ltr cat-en">{s.nameEn ?? '—'}</td>
                    <td><span className="cat-pill">{both(s.category, categories.find((c) => c.name === s.category)?.nameEn)}</span></td>
                    <td className="cat-act"><button type="button" className="cat-btn sm" onClick={() => setEditId(s.id)}>{t('تعديل')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length === 0 && <div className="cat-empty">{t('مفيش خدمات')}</div>}
          </div>
        </section>
      </main>
    </div>
  );
}
