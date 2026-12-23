import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import AttendanceImport from './AttendanceImport';

interface Employee {
  id: string;
  code: string;
  fullName: string;
}

type OtStatus = 'none' | 'pending' | 'approved' | 'rejected';

interface Rec {
  id: string;
  shiftDate: string;
  checkIn: string;
  checkOut: string | null;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  overtimeStatus: OtStatus;
  employee: Employee;
}

const otLabel: Record<OtStatus, string> = {
  none: '—',
  pending: 'معلّق',
  approved: 'معتمد',
  rejected: 'مرفوض',
};
const otColor: Record<OtStatus, string> = {
  none: '#64748b',
  pending: '#d97706',
  approved: '#16a34a',
  rejected: '#dc2626',
};

const input = { padding: 8, boxSizing: 'border-box' as const };
const btn = (bg: string) => ({
  padding: '6px 12px',
  background: bg,
  color: 'white',
  border: 'none',
  borderRadius: 6,
  cursor: 'pointer',
});

const fmt = (s: string | null) =>
  s
    ? new Date(s).toLocaleString('ar-EG', {
        timeZone: 'Africa/Cairo',
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : '—';

function toLocalInput(s: string | null) {
  if (!s) return '';
  const d = new Date(s);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function errMsg(err: unknown) {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data
    ?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
}

export default function Attendance() {
  const { can } = useAuth();
  const canRecord = can('attendance.record');
  const canEdit = can('attendance.edit');
  const canApprove = can('overtime.approve');

  const [records, setRecords] = useState<Rec[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [editId, setEditId] = useState<string | null>(null);
  const [ciVal, setCiVal] = useState('');
  const [coVal, setCoVal] = useState('');

  async function load() {
    try {
      const res = await api.get('/attendance', {
        params: { from: from || undefined, to: to || undefined },
      });
      setRecords(res.data);
    } catch (err) {
      setError(errMsg(err));
    }
  }

  useEffect(() => {
    load();
    if (canRecord) {
      api
        .get('/employees')
        .then((r) => setEmployees(r.data))
        .catch(() => undefined);
    }
    // eslint-disable-next-line
  }, []);

  async function act(fn: () => Promise<unknown>, ok: string) {
    setError('');
    setMsg('');
    try {
      await fn();
      setMsg(ok);
      setEditId(null);
      await load();
    } catch (err) {
      setError(errMsg(err));
    }
  }

  function startEdit(r: Rec) {
    setEditId(r.id);
    setCiVal(toLocalInput(r.checkIn));
    setCoVal(toLocalInput(r.checkOut));
  }

  function saveEdit(id: string) {
    const body: { checkIn?: string; checkOut?: string } = {};
    if (ciVal) body.checkIn = new Date(ciVal).toISOString();
    if (coVal) body.checkOut = new Date(coVal).toISOString();
    return act(() => api.patch(`/attendance/${id}`, body), 'تم تصحيح السجل');
  }

  return (
    <div dir="rtl" style={{ minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>الحضور والانصراف</strong>
        {(can('attendance.view') || can('overtime.approve')) && <Link to="/attendance/report" style={{ color: 'white' }}>التقرير الشهري</Link>}
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24 }}>
        {canEdit && <AttendanceImport onDone={load} />}
        {canRecord && (
          <section style={{ background: 'white', padding: 20, borderRadius: 12, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <select style={{ ...input, minWidth: 220 }} value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
              <option value="">اختر الموظف</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.code} - {e.fullName}</option>
              ))}
            </select>
            <button
              style={btn('#16a34a')}
              disabled={!employeeId}
              onClick={() => act(() => api.post('/attendance/check-in', { employeeId }), 'تم تسجيل الحضور')}
            >
              تسجيل حضور
            </button>
            <button
              style={btn('#dc2626')}
              disabled={!employeeId}
              onClick={() => act(() => api.post('/attendance/check-out', { employeeId }), 'تم تسجيل الانصراف')}
            >
              تسجيل انصراف
            </button>
          </section>
        )}

        {error && <p style={{ color: '#dc2626', margin: 0 }}>{error}</p>}
        {msg && <p style={{ color: '#16a34a', margin: 0 }}>{msg}</p>}

        <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
          <div style={{ display: 'flex', gap: 12, marginBottom: 16, alignItems: 'center', flexWrap: 'wrap' }}>
            <label>من</label>
            <input style={input} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            <label>إلى</label>
            <input style={input} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            <button style={btn('#2563eb')} onClick={load}>بحث</button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ textAlign: 'right', borderBottom: '2px solid #e2e8f0' }}>
                  <th>الموظف</th>
                  <th>يوم الوردية</th>
                  <th>الحضور</th>
                  <th>الانصراف</th>
                  <th>تأخير (د)</th>
                  <th>خروج مبكر (د)</th>
                  <th>إضافي (د)</th>
                  <th>حالة الإضافي</th>
                  {(canEdit || canApprove) && <th>إجراءات</th>}
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td>{r.employee?.fullName}</td>
                    <td>{r.shiftDate}</td>
                    {editId === r.id ? (
                      <>
                        <td><input style={input} type="datetime-local" value={ciVal} onChange={(e) => setCiVal(e.target.value)} /></td>
                        <td><input style={input} type="datetime-local" value={coVal} onChange={(e) => setCoVal(e.target.value)} /></td>
                      </>
                    ) : (
                      <>
                        <td>{fmt(r.checkIn)}</td>
                        <td>{fmt(r.checkOut)}</td>
                      </>
                    )}
                    <td>{r.lateMinutes}</td>
                    <td>{r.earlyLeaveMinutes}</td>
                    <td>{r.overtimeMinutes}</td>
                    <td style={{ color: otColor[r.overtimeStatus], fontWeight: 600 }}>{otLabel[r.overtimeStatus]}</td>
                    {(canEdit || canApprove) && (
                      <td style={{ display: 'flex', gap: 6, padding: '6px 0', flexWrap: 'wrap' }}>
                        {canEdit && editId !== r.id && (
                          <button style={btn('#475569')} onClick={() => startEdit(r)}>تصحيح</button>
                        )}
                        {canEdit && editId === r.id && (
                          <>
                            <button style={btn('#2563eb')} onClick={() => saveEdit(r.id)}>حفظ</button>
                            <button style={btn('#94a3b8')} onClick={() => setEditId(null)}>إلغاء</button>
                          </>
                        )}
                        {canApprove && r.overtimeStatus === 'pending' && (
                          <>
                            <button
                              style={btn('#16a34a')}
                              onClick={() => act(() => api.patch(`/attendance/${r.id}/overtime`, { approve: true }), 'تم اعتماد الإضافي')}
                            >
                              اعتماد
                            </button>
                            <button
                              style={btn('#dc2626')}
                              onClick={() => act(() => api.patch(`/attendance/${r.id}/overtime`, { approve: false }), 'تم رفض الإضافي')}
                            >
                              رفض
                            </button>
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {records.length === 0 && <p>لا توجد سجلات</p>}
        </section>
      </main>
    </div>
  );
}
