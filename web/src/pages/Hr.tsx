import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { hrTypes } from './hrTypes';

const status: Record<string, string> = { pending: 'معلّق', approved: 'معتمد', rejected: 'مرفوض' };
const empty = { employeeId: '', title: '', fromDate: '', toDate: '', amount: '' };

export default function Hr() {
  const { type = '' } = useParams();
  const approvals = type === 'approvals';
  const cfg = hrTypes[type];
  const [rows, setRows] = useState<any[]>([]);
  const [emps, setEmps] = useState<any[]>([]);
  const [f, setF] = useState(empty);
  const [error, setError] = useState('');

  const fail = (e: any) => setError(String(e.response?.data?.message ?? e.message));
  const load = () =>
    api.get('/hr', { params: approvals ? {} : { type } }).then((r) => setRows(r.data)).catch(fail);

  useEffect(() => {
    setF(empty); setRows([]); setError(''); load();
  }, [type]);
  useEffect(() => {
    api.get('/employees').then((r) => setEmps(r.data)).catch(fail);
  }, []);

  if (!cfg && !approvals) return <p>صفحة غير موجودة</p>;
  const has = (k: string) => cfg?.fields.includes(k);

  async function save() {
    if (has('e') && !f.employeeId) return setError('اختر الموظف');
    if (!f.title.trim()) return setError('اكتب ' + cfg.text);
    try {
      await api.post('/hr', {
        type, title: f.title.trim(),
        employeeId: f.employeeId || undefined,
        fromDate: f.fromDate || undefined,
        toDate: f.toDate || undefined,
        amount: f.amount ? Number(f.amount) : undefined,
      });
      setF(empty); setError(''); load();
    } catch (e) { fail(e); }
  }

  const decide = (id: string, approve: boolean) =>
    api.patch(`/hr/${id}`, { approve }).then(load).catch(fail);

  return (
    <main dir="rtl" style={{ padding: 24 }}>
      <Link to="/">الرئيسية</Link>
      <h2>{approvals ? 'الاعتمادات' : cfg.label}</h2>
      {cfg && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {has('e') && (
            <select value={f.employeeId} onChange={(e) => setF({ ...f, employeeId: e.target.value })}>
              <option value="">اختر الموظف</option>
              {emps.map((e) => <option key={e.id} value={e.id}>{e.code} - {e.fullName}</option>)}
            </select>
          )}
          <input placeholder={cfg.text} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          {has('d') && <label>من <input type="date" value={f.fromDate} onChange={(e) => setF({ ...f, fromDate: e.target.value })} /></label>}
          {has('t') && <label>إلى <input type="date" value={f.toDate} onChange={(e) => setF({ ...f, toDate: e.target.value })} /></label>}
          {has('a') && <input type="number" placeholder="القيمة" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />}
          <button onClick={save}>حفظ</button>
        </div>
      )}
      {error && <p style={{ color: 'crimson' }}>{error}</p>}
      <table style={{ width: '100%', marginTop: 16, textAlign: 'right' }}>
        <thead><tr><th>النوع</th><th>الموظف</th><th>البيان</th><th>من</th><th>إلى</th><th>القيمة</th><th>الحالة</th><th /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{hrTypes[r.type]?.label ?? ({ 'leave-request': 'طلب أجازة', 'shift-change': 'طلب تغيير وردية' } as Record<string, string>)[r.type]}</td><td>{r.employee}</td><td>{r.title}</td>
              <td>{r.fromDate}</td><td>{r.toDate}</td><td>{r.amount}</td><td>{status[r.status]}</td>
              <td>{r.status === 'pending' && <>
                <button onClick={() => decide(r.id, true)}>اعتماد</button>{' '}
                <button onClick={() => decide(r.id, false)}>رفض</button>
              </>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
