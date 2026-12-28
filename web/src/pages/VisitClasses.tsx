import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { errMsg } from './BookingForm';

interface Row { id: string; clinic: string; type: string; service: string; price: string | null; isActive: boolean }

export default function VisitClasses() {
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState('');

  const load = () => api.get('/clinic-services').then((r) => { setRows(r.data); }).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, []);

  const toggle = (id: string) => api.patch(`/clinic-services/${id}`).then(load).catch((e) => setMsg(errMsg(e)));
  const table = { background: 'white', width: '100%', borderRadius: 12, textAlign: 'right' as const };

  return (
    <div dir="rtl" style={{ padding: 24, background: '#f1f5f9', minHeight: '100vh', color: '#0f172a' }}>
      <Link to="/">الرئيسية</Link> | <Link to="/clinics">العيادات</Link> | <Link to="/prices">قوائم الأسعار</Link>
      <h2>كشوفات العيادات وأسعارها</h2>
      {msg && <p style={{ color: '#b91c1c' }}>{msg}</p>}
      <p>أنواع الكشف بتنزل تلقائي مع أي عيادة جديدة. الأسعار بتتظبط من قوائم الأسعار والشركات.</p>
      <table style={table}>
        <thead><tr><th>العيادة</th><th>نوع الكشف</th><th>اسم الخدمة في الأسعار</th><th>السعر الأساسي</th><th>الحالة</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.clinic}</td><td>{r.type}</td><td>{r.service}</td><td>{r.price ?? 'من غير سعر'}</td>
              <td><button onClick={() => toggle(r.id)}>{r.isActive ? 'شغال (إيقاف)' : 'موقوف (تشغيل)'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
