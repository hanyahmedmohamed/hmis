import { useState } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { api } from '../api';

// [اسم العمود في الشيت، اسم الحقل، مطلوب، النوع]
type Kind = 'text' | 'bool' | 'int' | 'type';
const COLS: [string, string, boolean, Kind][] = [
  ['الاسم بالإنجليزية', 'nameEn', true, 'text'], ['الاسم بالعربية', 'name', true, 'text'], ['الباركود', 'barcode', false, 'text'],
  ['التصنيف المالي', 'financialCategory', true, 'text'], ['التصنيف', 'category', true, 'text'], ['تصنيف التسعير', 'pricingCategory', false, 'text'],
  ['مستثني', 'excluded', false, 'bool'], ['الكود', 'code', true, 'text'], ['له تاريخ صلاحية', 'hasExpiry', true, 'bool'],
  ['صنف جردي', 'isStock', true, 'bool'], ['الوصف', 'description', false, 'text'], ['وصفة طبية', 'isPrescription', true, 'bool'],
  ['نشط', 'isActive', true, 'bool'], ['المصنع', 'manufacturer', false, 'text'], ['المورد', 'supplier', false, 'text'],
  ['الوحدة الكبرى', 'bigUnit', true, 'text'], ['الوحدة الصغرى', 'unit', true, 'text'], ['معامل التحويل', 'conversionFactor', true, 'int'],
  ['النوع', 'itemType', true, 'type'], ['حد الطلب', 'minQty', false, 'int'], ['طباعة الباركود', 'printBarcode', false, 'bool'],
  ['عدد نسخ الباركود', 'barcodeCopies', false, 'int'], ['ملاحظات', 'notes', false, 'text'], ['الآثار الجانبية', 'sideEffects', false, 'text'],
];
const BOOL: Record<string, boolean> = { 'نعم': true, 'لا': false, yes: true, no: false, '1': true, '0': false, true: true, false: false };
const TYPES: Record<string, string> = { 'دواء': 'drug', 'مستلزم': 'supply', 'صنف آخر': 'other' };
const BATCH = 40;

function toItem(row: Record<string, unknown>) {
  const item: Record<string, unknown> = {};
  for (const [header, key, , kind] of COLS) {
    const v = String(row[header] ?? '').trim();
    if (!v) continue;
    item[key] = kind === 'bool' ? (BOOL[v.toLowerCase()] ?? v) : kind === 'int' ? Number(v) : kind === 'type' ? (TYPES[v] ?? v) : v;
  }
  return item;
}

async function downloadTemplate() {
  const [o, c] = await Promise.all([api.get('/items/form-options'), api.get('/items/categories')]);
  const lists = [o.data.financial, c.data.map((x: { name: string }) => x.name), o.data.suppliers.map((x: { name: string }) => x.name), Object.keys(TYPES), ['نعم', 'لا']] as string[][];
  const rows = Array.from({ length: Math.max(...lists.map((l) => l.length)) }, (_, i) => lists.map((l) => l[i] ?? ''));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([COLS.map((x) => x[0])]), 'الأصناف');
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['التصنيف المالي', 'التصنيف', 'المورد', 'النوع', 'نعم/لا'], ...rows]), 'القيم المتاحة');
  XLSX.writeFile(book, 'items-template.xlsx');
}

export default function ItemsImport() {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [results, setResults] = useState<(string | null)[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function read(file?: File) {
    setRows([]); setResults([]); setMsg('');
    if (!file) return;
    try {
      const book = XLSX.read(await file.arrayBuffer());
      const data = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets[book.SheetNames[0]], { defval: '' });
      const missing = COLS.filter(([h, , required]) => required && !(h in (data[0] ?? {}))).map((c) => c[0]);
      if (!data.length) return setMsg('الشيت فاضي');
      if (missing.length) return setMsg(`أعمدة ناقصة: ${missing.join('، ')}`);
      setRows(data);
    } catch { setMsg('تعذر قراءة الملف'); }
  }

  async function upload() {
    setBusy(true);
    const done: (string | null)[] = [];
    try {
      for (let i = 0; i < rows.length; i += BATCH) {
        const r = await api.post('/items/import', { rows: rows.slice(i, i + BATCH).map(toItem) });
        done.push(...r.data.results);
        setResults([...done]);
        setMsg(`اترفع ${done.length} من ${rows.length}`);
      }
      setMsg(`اتضاف ${done.filter((x) => !x).length} صنف، وفشل ${done.filter(Boolean).length}`);
    } catch {
      setMsg(`الرفع وقف بعد ${done.length} صف. راجع الأصناف وارفع تاني (المتكرر هيترفض)`);
    }
    setBusy(false);
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>استيراد الأصناف من إكسل</h1>
        <Link to="/items">الأصناف</Link>
      </header>
      <p>
        <button onClick={() => downloadTemplate().catch(() => setMsg('تعذر تنزيل القالب'))}>تنزيل القالب</button>{' '}
        <input type="file" accept=".xlsx,.xls,.csv" disabled={busy} onChange={(e) => read(e.target.files?.[0])} />{' '}
        <button onClick={upload} disabled={busy || !rows.length || results.length > 0}>رفع {rows.length || ''} صنف</button>
      </p>
      <p style={{ color: '#2563eb' }}>{msg}</p>
      {results.some(Boolean) && (
        <table style={{ width: '100%', textAlign: 'right' }}>
          <thead><tr><th>رقم الصف في الشيت</th><th>الاسم</th><th>سبب الرفض</th></tr></thead>
          <tbody>
            {results.map((error, i) => error && (
              <tr key={i}><td>{Number(rows[i].__rowNum__ ?? i + 1) + 1}</td><td>{String(rows[i]['الاسم بالعربية'])}</td><td style={{ color: '#dc2626' }}>{error}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
