import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Row {
  employeeId: string;
  code: string;
  fullName: string;
  department: string;
  presentDays: number;
  absentDays: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  approvedOvertime: number;
  pendingOvertime: number;
  rejectedOvertime: number;
}

const columns: [keyof Row, string][] = [
  ['code', 'الكود'],
  ['fullName', 'الموظف'],
  ['department', 'القسم'],
  ['presentDays', 'أيام الحضور'],
  ['absentDays', 'الغياب'],
  ['lateMinutes', 'تأخير (د)'],
  ['earlyLeaveMinutes', 'خروج مبكر (د)'],
  ['approvedOvertime', 'إضافي معتمد (د)'],
  ['pendingOvertime', 'إضافي معلّق (د)'],
  ['rejectedOvertime', 'إضافي مرفوض (د)'],
];

const currentMonth = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }).slice(0, 7);

export default function AttendanceReport() {
  const [month, setMonth] = useState(currentMonth);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!month) return;
    let cancelled = false;
    setError('');
    setRows([]);
    api
      .get('/attendance/report', { params: { month } })
      .then((r) => {
        if (!cancelled) setRows(r.data);
      })
      .catch(() => {
        if (!cancelled) setError('تعذّر تحميل التقرير');
      });
    return () => {
      cancelled = true;
    };
  }, [month]);

  function exportCsv() {
    const cell = (v: string | number) => {
      const s = String(v);
      const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [
      columns.map(([, label]) => cell(label)).join(','),
      ...rows.map((r) => columns.map(([key]) => cell(r[key])).join(',')),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `attendance-${month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>تقرير الحضور الشهري</strong>
        <Link to="/attendance" style={{ color: 'white' }}>الحضور</Link>
      </header>
      <main style={{ padding: 24 }}>
        <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
          <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
            <button onClick={exportCsv} disabled={rows.length === 0} style={{ padding: '8px 16px', background: '#16a34a', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer' }}>تصدير CSV</button>
          </div>
          {error && <p style={{ color: '#dc2626' }}>{error}</p>}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
              <thead>
                <tr>{columns.map(([key, label]) => <th key={key}>{label}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.employeeId} style={{ borderTop: '1px solid #e2e8f0' }}>
                    {columns.map(([key]) => <td key={key}>{r[key]}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!error && rows.length === 0 && <p>لا توجد بيانات</p>}
        </section>
      </main>
    </div>
  );
}

