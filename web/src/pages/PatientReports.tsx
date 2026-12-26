import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { api } from '../api';

interface Report { key: string; title: string; filters: string[] }
interface Opt { id: string; name: string }
interface Patient { id: string; mrn: string; fullName: string }
type Row = Record<string, string | number | null>;

const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function PatientReports() {
  const [reports, setReports] = useState<Report[]>([]);
  const [companies, setCompanies] = useState<Opt[]>([]);
  const [key, setKey] = useState('');
  const [f, setF] = useState({ from: '', to: '', gender: '', companyId: '' });
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<Patient[]>([]);
  const [patientId, setPatientId] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const report = reports.find((r) => r.key === key);
  const has = (name: string) => !!report?.filters.includes(name);
  const columns = rows?.length ? Object.keys(rows[0]) : [];

  useEffect(() => {
    api.get('/patient-reports').then((r) => {
      setReports(r.data.reports);
      setCompanies(r.data.companies);
      setKey(r.data.reports[0]?.key ?? '');
      if (!r.data.reports.length) setMsg('مفيش تقارير متاحة لدورك');
    }).catch((e) => setMsg(errMsg(e)));
  }, []);

  // أي تغيير في الفلاتر بيمسح النتيجة القديمة علشان متتصدرش بالغلط
  function change(patch: Partial<typeof f>) {
    setF({ ...f, ...patch });
    setRows(null);
  }

  async function findPatients() {
    setMsg(''); setRows(null); setPatientId('');
    if (!search.trim()) return setMsg('اكتب اسم المريض أو رقم الملف');
    try {
      const list: Patient[] = (await api.get('/patients', { params: { search } })).data;
      setFound(list);
      if (list.length === 1) setPatientId(list[0].id);
      if (!list.length) setMsg('مفيش مريض بالبيانات دي');
    } catch (e) { setMsg(errMsg(e)); }
  }

  async function run() {
    if (!report) return;
    if (has('patient') && !patientId) return setMsg('دوّر على المريض واختاره الأول');
    if (f.from && f.to && f.from > f.to) return setMsg('تاريخ البداية بعد تاريخ النهاية');
    const params: Record<string, string> = {};
    if (has('dates')) { if (f.from) params.from = f.from; if (f.to) params.to = f.to; }
    if (has('gender') && f.gender) params.gender = f.gender;
    if (has('company') && f.companyId) params.companyId = f.companyId;
    if (has('patient')) params.patientId = patientId;
    setBusy(true); setMsg(''); setRows(null);
    try {
      const { data } = await api.get(`/patient-reports/${report.key}`, { params });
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
    XLSX.writeFile(book, `${report.key}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>تقارير المرضى</h1>
        <Link to="/">الرئيسية</Link>
      </header>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <select value={key} disabled={busy} onChange={(e) => { setKey(e.target.value); setRows(null); setMsg(''); }}>
          {reports.map((r) => <option key={r.key} value={r.key}>{r.title}</option>)}
        </select>
        {has('patient') && (
          <>
            <input placeholder="اسم المريض أو رقم الملف" value={search} onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') findPatients(); }} />
            <button onClick={findPatients}>بحث</button>
            {found.length > 0 && (
              <select value={patientId} onChange={(e) => { setPatientId(e.target.value); setRows(null); }}>
                <option value="">اختار المريض</option>
                {found.map((p) => <option key={p.id} value={p.id}>{p.mrn} - {p.fullName}</option>)}
              </select>
            )}
          </>
        )}
        {has('dates') && (
          <>
            <label>من <input type="date" value={f.from} onChange={(e) => change({ from: e.target.value })} /></label>
            <label>إلى <input type="date" value={f.to} onChange={(e) => change({ to: e.target.value })} /></label>
          </>
        )}
        {has('gender') && (
          <select value={f.gender} onChange={(e) => change({ gender: e.target.value })}>
            <option value="">كل الأنواع</option>
            <option value="M">ذكر</option>
            <option value="F">أنثى</option>
          </select>
        )}
        {has('company') && (
          <select value={f.companyId} onChange={(e) => change({ companyId: e.target.value })}>
            <option value="">كل جهات التعاقد</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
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
    </div>
  );
}
