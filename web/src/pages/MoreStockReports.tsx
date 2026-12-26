import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { api } from '../api';

interface Report { key: string; title: string; filters: string[] }
interface Opt { id: string; name: string }
type Row = Record<string, string | number | null>;

const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function MoreStockReports({ stores }: { stores: Opt[] }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [key, setKey] = useState('');
  const [f, setF] = useState({ storeId: '', from: '', to: '', days: '90' });
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const report = reports.find((r) => r.key === key);
  const has = (name: string) => !!report?.filters.includes(name);
  const columns = rows?.length ? Object.keys(rows[0]) : [];

  useEffect(() => {
    api.get('/stock-reports/more')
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
    if (has('store') && f.storeId) params.storeId = f.storeId;
    if (has('dates')) { if (f.from) params.from = f.from; if (f.to) params.to = f.to; }
    if (has('days') && f.days) params.days = f.days;
    setBusy(true); setMsg(''); setRows(null);
    try {
      const { data } = await api.get(`/stock-reports/more/${report.key}`, { params });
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
    XLSX.writeFile(book, `stock-${report.key}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <select value={key} disabled={busy} onChange={(e) => { setKey(e.target.value); setRows(null); setMsg(''); }}>
          {reports.map((r) => <option key={r.key} value={r.key}>{r.title}</option>)}
        </select>
        {has('store') && (
          <select value={f.storeId} onChange={(e) => change({ storeId: e.target.value })}>
            <option value="">كل المخازن المسموحة</option>
            {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        {has('dates') && (
          <>
            <label>من <input type="date" value={f.from} onChange={(e) => change({ from: e.target.value })} /></label>
            <label>إلى <input type="date" value={f.to} onChange={(e) => change({ to: e.target.value })} /></label>
          </>
        )}
        {has('days') && (
          <label>بدون صرف من <input type="number" min={1} max={3650} style={{ width: 70 }} value={f.days} onChange={(e) => change({ days: e.target.value })} /> يوم</label>
        )}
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
    </>
  );
}
