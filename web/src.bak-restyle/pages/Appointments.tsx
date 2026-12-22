import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Patient {
  id: string;
  mrn: string;
  fullName: string;
}

interface Doctor {
  id: string;
  specialization: string;
  user?: { fullName: string };
}

interface Appointment {
  id: string;
  startsAt: string;
  endsAt: string;
  status: 'booked' | 'completed' | 'cancelled';
  patient: Patient;
  doctor: Doctor;
}

const statusNames = { booked: 'محجوز', completed: 'تم', cancelled: 'ملغي' };
const input = { padding: 8, width: '100%', boxSizing: 'border-box' as const };

export default function Appointments() {
  const { user } = useAuth();
  const canBook = user?.role === 'admin' || user?.role === 'receptionist';

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [patientId, setPatientId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('10:00');

  async function load() {
    try {
      const [a, p, d] = await Promise.all([
        api.get('/appointments'),
        api.get('/patients'),
        api.get('/doctors'),
      ]);
      setAppointments(a.data);
      setPatients(p.data);
      setDoctors(d.data);
    } catch {
      setError('تعذّر تحميل البيانات');
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleBook(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      // الوقت اللي المستخدم كتبه بيتحسب بتوقيت جهازه، والباك بيحوّله لتوقيت القاهرة
      const startsAt = new Date(`${date}T${time}:00`).toISOString();
      await api.post('/appointments', { patientId, doctorId, startsAt });
      setMsg('تم حجز الموعد');
      load();
    } catch (err: unknown) {
      const m = (err as { response?: { data?: { message?: string | string[] } } })
        .response?.data?.message;
      setError(Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ'));
    }
  }

  async function handleCancel(id: string) {
    if (!confirm('تأكيد إلغاء الموعد؟')) return;
    try {
      await api.patch(`/appointments/${id}/cancel`);
      load();
    } catch {
      setError('تعذّر إلغاء الموعد');
    }
  }

  async function handleCheckIn(id: string) {
    setError('');
    setMsg('');
    try {
      await api.post(`/visits/from-appointment/${id}`, {});
      setMsg('تم تسجيل وصول المريض وفتح زيارة له في شاشة العيادات');
      load();
    } catch (err: unknown) {
      const m = (err as { response?: { data?: { message?: string | string[] } } })
        .response?.data?.message;
      setError(Array.isArray(m) ? m.join(' - ') : (m ?? 'تعذّر تسجيل الوصول'));
    }
  }

  const fmt = (iso: string) =>
    new Date(iso).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>المواعيد</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24, gridTemplateColumns: canBook ? '1fr 2fr' : '1fr' }}>
        {canBook && (
          <form onSubmit={handleBook} style={{ background: 'white', padding: 20, borderRadius: 12, alignSelf: 'start' }}>
            <h3 style={{ marginTop: 0 }}>حجز موعد</h3>
            <label>المريض</label>
            <select style={input} value={patientId} onChange={(e) => setPatientId(e.target.value)} required>
              <option value="">اختر مريض</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.mrn} - {p.fullName}</option>
              ))}
            </select>
            <label>الدكتور</label>
            <select style={input} value={doctorId} onChange={(e) => setDoctorId(e.target.value)} required>
              <option value="">اختر دكتور</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>{d.user?.fullName} - {d.specialization}</option>
              ))}
            </select>
            <label>التاريخ</label>
            <input style={input} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            <label>الوقت</label>
            <input style={input} type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} required />
            <button type="submit" style={{ marginTop: 12, width: '100%', padding: 10, background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
              حجز
            </button>
          </form>
        )}

        <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
          {error && <p style={{ color: '#dc2626', marginTop: 0 }}>{error}</p>}
          {msg && <p style={{ color: '#16a34a', marginTop: 0 }}>{msg}</p>}
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'right', borderBottom: '2px solid #e2e8f0' }}>
                <th>الموعد</th>
                <th>المريض</th>
                <th>الدكتور</th>
                <th>الحالة</th>
                {canBook && <th></th>}
              </tr>
            </thead>
            <tbody>
              {appointments.map((a) => (
                <tr key={a.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td>{fmt(a.startsAt)}</td>
                  <td>{a.patient.fullName}</td>
                  <td>{a.doctor.user?.fullName ?? a.doctor.specialization}</td>
                  <td>{statusNames[a.status]}</td>
                  {canBook && (
                    <td>
                      {a.status === 'booked' && (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button onClick={() => handleCheckIn(a.id)} style={{ color: 'white', background: '#16a34a', border: 'none', borderRadius: 6, cursor: 'pointer', padding: '4px 12px' }}>
                            وصل المريض
                          </button>
                          <button onClick={() => handleCancel(a.id)} style={{ color: '#dc2626', background: 'none', border: '1px solid #dc2626', borderRadius: 6, cursor: 'pointer' }}>
                            إلغاء
                          </button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {appointments.length === 0 && <p>لا توجد مواعيد</p>}
        </section>
      </main>
    </div>
  );
}
