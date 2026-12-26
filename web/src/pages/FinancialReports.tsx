import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { api } from '../api';

interface Report { key: string; group: string; title: string; filters: string[] }
type Row = Record<string, string | number | null>;

const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function FinancialReports() {
  const [reports, setReports] = useState<Report[]>([]);
  const [key, setKey] = useState('');
  const [f, setF] = useState({ from: '', to: '', account: '' });
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const report = reports.find((r) => r.key === key);
  const has = (name: string) => !!report?.filters.includes(name);
  const columns = rows?.length ? Object.keys(rows[0]) : [];
  const groups = [...new Set(reports.map((r) => r.group))];

  useEffect(() => {
    api.get('/financial-reports')
      .then((r) => { setReports(r.data); setKey(r.data[0]?.key ?? ''); })
      .catch((e) => setMsg(errMsg(e)));
  }, []);

  function change(patch: Partial<typeof f>) {
    setF({ ...f, ...patch });
    setRows(null);
  }

  async function run() {
    if (!report) return;
    const params: Record<string, string> = {};
    if (has('dates')) { if (f.from) params.from = f.from; if (f.to) params.to = f.to; }
    if (has('account') && f.account.trim()) params.account = f.account.trim();
    setBusy(true); setMsg(''); setRows(null);
    try {
      const { data } = await api.get(`/financial-reports/${report.key}`, { params });
      setRows(data.rows);
      if (data.truncated) setMsg(`النتيجة أكبر من ${data.rows.length} سطر، ضيّق الفلاتر`);
    } catch (e) { setMsg(errMsg(e)); }
    setBusy(false);
  }

  function exportExcel() {
    if (!report || !rows?.length) return;
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows), 'report');
    book.Workbook = { Views: [{ RTL: true }] };
    XLSX.writeFile(book, `finance-${report.key}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>التقارير المالية</h1>
        <Link to="/">الرئيسية</Link>
      </header>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <select value={key} disabled={busy} onChange={(e) => { setKey(e.target.value); setRows(null); setMsg(''); }}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {reports.filter((r) => r.group === g).map((r) => <option key={r.key} value={r.key}>{r.title}</option>)}
            </optgroup>
          ))}
        </select>
        {has('dates') && (
          <>
            <label>من <input type="date" value={f.from} onChange={(e) => change({ from: e.target.value })} /></label>
            <label>إلى <input type="date" value={f.to} onChange={(e) => change({ to: e.target.value })} /></label>
          </>
        )}
        {has('account') && <input placeholder="اسم الحساب (اختياري)" value={f.account} onChange={(e) => change({ account: e.target.value })} />}
        <button onClick={run} disabled={busy || !report}>{busy ? 'جارٍ التحميل...' : 'عرض'}</button>
        <button onClick={exportExcel} disabled={!rows?.length}>تصدير Excel</button>
      </div>

      <p style={{ color: '#2563eb' }} role="status">{msg}</p>
      {rows && <p>{rows.length ? `عدد السطور: ${rows.length}` : 'مفيش بيانات بالفلاتر دي'}</p>}

      {columns.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', textAlign: 'right' }}>
            <thead><tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>{rows!.map((r, i) => (
              <tr key={i}>{columns.map((c) => <td key={c}>{r[c]}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
