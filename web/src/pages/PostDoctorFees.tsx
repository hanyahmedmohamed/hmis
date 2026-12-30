import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

type Row = { id: string; date: string; patient: string; description: string; doctorId: string | null; net: number; collected: number; rate: number | null; posted: number; due: number };
type Doctor = { id: string; name: string };
const errMsg = (e: unknown) => String((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'حصل خطأ');

export default function PostDoctorFees() {
  const [rows, setRows] = useState<Row[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [f, setF] = useState({ from: '', to: '', doctorId: '' });
  const [skip, setSkip] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api.get('/finance/post-doctor-fees', { params: f }).then((r) => { setRows(r.data); setSkip([]); }).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { api.get('/finance/post-doctor-fees/lookups').then((r) => setDoctors(r.data.doctors)).catch((e) => setMsg(errMsg(e))); }, []);
  useEffect(() => { load(); }, [f.from, f.to, f.doctorId]);

  const ready = (r: Row) => !!r.doctorId && r.rate !== null && r.due !== 0;
  const chosen = rows.filter((r) => ready(r) && !skip.includes(r.id));
  const total = chosen.reduce((s, r) => s + Math.round(r.due * 100), 0) / 100;

  const setDoctor = (id: string, doctorId: string) =>
    api.patch(`/finance/post-doctor-fees/${id}/doctor`, { doctorId }).then(load).catch((e) => setMsg(errMsg(e)));
  const post = () => {
    setBusy(true);
    api.post('/finance/post-doctor-fees', { chargeIds: chosen.map((r) => r.id) })
      .then((r) => { setMsg(`تم ترحيل ${r.data.count} بند بمبلغ ${r.data.amount}`); return load(); })
      .catch((e) => setMsg(errMsg(e)))
      .finally(() => setBusy(false));
  };

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>ترحيل أتعاب الأطباء</h1>
        <nav><Link to="/finance">المالية</Link><Link to="/">الرئيسية</Link></nav>
      </header>
      {msg && <p>{msg}</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <label>من <input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
        <label>إلى <input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
        <select value={f.doctorId} onChange={(e) => setF({ ...f, doctorId: e.target.value })}>
          <option value="">كل الأطباء</option>
          {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <button disabled={busy || !chosen.length} onClick={post}>ترحيل ({chosen.length}) بإجمالي {total}</button>
      </div>
      <table>
        <thead><tr><th></th><th>التاريخ</th><th>المريض</th><th>الخدمة</th><th>الطبيب</th><th>القيمة</th><th>المحصل</th><th>النسبة %</th><th>اترحل قبل كده</th><th>المستحق</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}>
            <td><input type="checkbox" disabled={!ready(r)} checked={ready(r) && !skip.includes(r.id)}
              onChange={(e) => setSkip(e.target.checked ? skip.filter((x) => x !== r.id) : [...skip, r.id])} /></td>
            <td>{r.date}</td><td>{r.patient}</td><td>{r.description}</td>
            <td><select disabled={r.posted !== 0} value={r.doctorId ?? ''} onChange={(e) => setDoctor(r.id, e.target.value)}>
              <option value="" disabled>اختار الطبيب</option>
              {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select></td>
            <td>{r.net}</td><td>{r.collected}</td><td>{r.rate ?? 'مفيش نسبة'}</td><td>{r.posted}</td><td>{r.rate === null ? '-' : r.due}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
