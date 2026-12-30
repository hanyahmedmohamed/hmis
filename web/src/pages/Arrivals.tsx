import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { errMsg } from './BookingForm';

interface Row { id: string; source: 'appointment' | 'visit'; patient: string; mrn: string; doctor: string | null; clinic: string | null; time: string | null; visitType: string | null }

export default function Arrivals({ version, onCheckIn }: { version: number; onCheckIn: () => void }) {
  const { user, hasRole } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState('');
  const load = () => api.get('/booking/arrivals').then((r) => setRows(r.data)).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, [version]);

  async function checkIn(r: Row) {
    setMsg('');
    try {
      await api.post(r.source === 'appointment' ? `/visits/from-appointment/${r.id}` : `/booking/visit/${r.id}/present`, {});
      setMsg(`تم تسجيل وصول ${r.patient}`);
      await load();
      onCheckIn();
    } catch (err) { setMsg(errMsg(err)); }
  }

  // وصول حجز الكول سنتر للأدمن والاستقبال بس (نفس صلاحية الـ API)
  const canAppointment = user?.role === 'admin' || hasRole('receptionist');

  return (
    <section style={{ background: 'white', padding: 18, borderRadius: 12 }}>
      <h3 style={{ marginTop: 0 }}>في انتظار الوصول النهارده ({rows.length})</h3>
      {msg && <p>{msg}</p>}
      <table style={{ width: '100%', textAlign: 'right' }}>
        <thead><tr><th>الوقت</th><th>المريض</th><th>العيادة</th><th>الطبيب</th><th>نوع الزيارة</th><th></th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.time ?? '-'}</td><td>{r.mrn} - {r.patient}</td><td>{r.clinic ?? '-'}</td><td>{r.doctor ?? '-'}</td><td>{r.visitType ?? '-'}</td>
              <td>{(r.source === 'visit' || canAppointment) && <button type="button" onClick={() => checkIn(r)}>Check in</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
