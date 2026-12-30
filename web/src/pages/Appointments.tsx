import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import BookingForm from './BookingForm';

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

export default function Appointments() {
  const { user, hasRole } = useAuth();
  const canBook = user?.role === 'admin' || hasRole('receptionist');

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    try {
      const a = await api.get('/appointments');
      setAppointments(a.data);
    } catch {
      setError('تعذّر تحميل البيانات');
    }
  }

  useEffect(() => {
    load();
  }, []);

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
    <div dir="rtl" style={{ minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>المواعيد</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24, gridTemplateColumns: '1fr' }}>
        {canBook && (
          <BookingForm mode="call" onSaved={load} />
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
