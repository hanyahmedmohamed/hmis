import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { errMsg } from './BookingForm';

interface Row { id: string; name: string; isActive: boolean; doctor: string | null; service: string }

export default function VisitClasses() {
  const [rows, setRows] = useState<Row[]>([]);
  const [doctors, setDoctors] = useState<{ id: string; name: string }[]>([]);
  const [name, setName] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => api.get('/visit-classes').then((r) => { setRows(r.data.classes); setDoctors(r.data.doctors); }).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, []);

  async function add(e: FormEvent) {
    e.preventDefault();
    setMsg('');
    try {
      await api.post('/visit-classes', { name, ...(doctorId ? { doctorId } : {}) });
      setName('');
      setDoctorId('');
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }
  const toggle = (id: string) => api.patch(`/visit-classes/${id}`).then(load).catch((e) => setMsg(errMsg(e)));

  return (
    <div dir="rtl" style={{ padding: 24, background: '#f1f5f9', minHeight: '100vh', color: '#0f172a' }}>
      <Link to="/">الرئيسية</Link> | <Link to="/prices">قوائم الأسعار</Link>
      <h2>تصنيفات الكشف</h2>
      <form onSubmit={add} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <input placeholder="اسم التصنيف" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
        <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
          <option value="">كل الدكاترة</option>
          {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <button>إضافة</button>
      </form>
      {msg && <p style={{ color: '#b91c1c' }}>{msg}</p>}
      <table style={{ background: 'white', width: '100%', borderRadius: 12, textAlign: 'right' }}>
        <thead><tr><th>التصنيف</th><th>الدكتور</th><th>اسم الخدمة في الأسعار</th><th>الحالة</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td>
              <td>{r.doctor ?? 'الكل'}</td>
              <td>{r.service}</td>
              <td><button onClick={() => toggle(r.id)}>{r.isActive ? 'شغال (إيقاف)' : 'موقوف (تشغيل)'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
