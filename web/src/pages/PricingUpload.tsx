import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { api } from '../api';

interface Row { section: string; code: string; name: string; nameEn: string; price: number }
interface Opt { id: string; name: string }

const errMsg = (e: unknown) => {
  const m = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};
const text = (v: unknown) => String(v ?? '').trim();

// ترتيب الأعمدة: الاسم الإنجليزي، السعر، الاسم العربي، الكود. والسطر اللي فيه العمود الأول بس هو عنوان القسم
function parse(data: unknown[][]) {
  const rows: Row[] = [];
  const skipped: string[] = [];
  const codes = new Set<string>();
  const names = new Set<string>();
  let section = '';
  data.forEach((r, i) => {
    const [nameEn, rawPrice, name, code] = [text(r[0]), text(r[1]), text(r[2]), text(r[3]).toUpperCase()];
    if (nameEn && !rawPrice && !name && !code) { section = nameEn; return; }
    if (code === 'CODE' || (!nameEn && !rawPrice && !name && !code)) return;
    const price = Math.round(Number(rawPrice) * 100) / 100;
    const reason = !section ? 'من غير قسم'
      : !/^[A-Z0-9_-]+$/.test(code) ? 'كود ناقص أو غير صحيح'
      : codes.has(code) ? 'كود مكرر'
      : name.length < 2 ? 'الاسم العربي ناقص'
      : names.has(name) ? 'الاسم العربي مكرر'
      : !rawPrice || !Number.isFinite(price) || price < 0 ? 'سعر ناقص أو مش رقم' : '';
    if (reason) { skipped.push(`سطر ${i + 1} (${code || name || nameEn}): ${reason}`); return; }
    codes.add(code);
    names.add(name);
    rows.push({ section, code, name, nameEn, price });
  });
  return { rows, skipped };
}

export default function PricingUpload() {
  const [lists, setLists] = useState<Opt[]>([]);
  const [categories, setCategories] = useState<Opt[]>([]);
  const [listId, setListId] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const loadCategories = () => api.get('/categories').then((r) => setCategories(r.data));
  useEffect(() => {
    api.get('/prices').then((r) => { setLists(r.data.lists); setListId(r.data.current); }).catch((e) => setMsg(errMsg(e)));
    loadCategories().catch((e) => setMsg(errMsg(e)));
  }, []);

  const read = async (file?: File) => {
    if (!file) return;
    const wb = XLSX.read(await file.arrayBuffer());
    const result = parse(XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', blankrows: true }));
    setRows(result.rows); setSkipped(result.skipped); setMsg('');
  };

  const sections = [...new Set(rows.map((r) => r.section))];
  const missing = sections.filter((s) => !categories.some((c) => c.name === s));

  const upload = async () => {
    setBusy(true);
    let done = 0;
    try {
      for (const name of missing) await api.post('/categories', { name });
      await loadCategories();
      for (const category of sections) {
        const list = rows.filter((r) => r.section === category);
        for (let i = 0; i < list.length; i += 200) {
          const chunk = list.slice(i, i + 200).map(({ code, name, nameEn, price }) => ({ code, name, nameEn, price }));
          await api.post(`/catalog/list/${listId}/bulk`, { category, rows: chunk });
          done += chunk.length;
          setMsg(`اتحمل ${done} من ${rows.length}`);
        }
      }
      setMsg(`تم تحميل ${done} خدمة`);
    } catch (e) {
      setMsg(`${errMsg(e)} (اتحمل ${done} قبل الخطأ)`);
    }
    setBusy(false);
  };

  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>تحميل تسعير الخدمات</h1><Link to="/">الرئيسية</Link></header>
      <select value={listId} onChange={(e) => setListId(e.target.value)}>
        {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      <input type="file" accept=".xlsx,.xls" onChange={(e) => { read(e.target.files?.[0]).catch(() => setMsg('مش قادر أقرا الملف')); }} />
      <p style={{ color: '#2563eb' }}>{msg}</p>
      {rows.length > 0 && (
        <>
          <p>{rows.length} خدمة في {sections.length} قسم. أقسام جديدة هتتضاف: {missing.join('، ') || 'مفيش'}</p>
          <button disabled={busy || !listId} onClick={upload}>تحميل</button>
        </>
      )}
      {skipped.length > 0 && (
        <>
          <h3>سطور مش هتتحمل ({skipped.length})</h3>
          <ul>{skipped.map((s) => <li key={s}>{s}</li>)}</ul>
        </>
      )}
    </div>
  );
}
