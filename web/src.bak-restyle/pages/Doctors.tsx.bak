import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Schedule {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

interface Doctor {
  id: string;
  specialization: string;
  slotMinutes: number;
  user: { fullName: string; email: string };
  schedules: Schedule[];
}

const days = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const input = { padding: 8, width: '100%', boxSizing: 'border-box' as const };

export default function Doctors() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState(6);
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('14:00');

  async function load() {
    try {
      const res = await api.get('/doctors');
      setDoctors(res.data);
    } catch {
      setError('تعذّر تحميل الأطباء');
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await api.post('/doctors', {
        fullName,
        email,
        password,
        specialization,
        schedules: [{ dayOfWeek, startTime, endTime }],
      });
      setMsg('تم إضافة الدكتور');
      setFullName('');
      setEmail('');
      setPassword('');
      setSpecialization('');
      load();
    } catch (err: unknown) {
      const m = (err as { response?: { data?: { message?: string | string[] } } })
        .response?.data?.message;
      setError(Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ'));
    }
  }

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>الأطباء</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24, gridTemplateColumns: isAdmin ? '1fr 2fr' : '1fr' }}>
        {isAdmin && (
          <form onSubmit={handleAdd} style={{ background: 'white', padding: 20, borderRadius: 12, alignSelf: 'start' }}>
            <h3 style={{ marginTop: 0 }}>إضافة دكتور</h3>
            <label>الاسم</label>
            <input style={input} value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            <label>الإيميل</label>
            <input style={input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <label>الباسورد (8 حروف على الأقل)</label>
            <input style={input} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
            <label>التخصص</label>
            <input style={input} value={specialization} onChange={(e) => setSpecialization(e.target.value)} required />
            <label>يوم الشغل</label>
            <select style={input} value={dayOfWeek} onChange={(e) => setDayOfWeek(Number(e.target.value))}>
              {days.map((d, i) => (
                <option key={i} value={i}>{d}</option>
              ))}
            </select>
            <label>من</label>
            <input style={input} type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
            <label>إلى</label>
            <input style={input} type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
            {error && <p style={{ color: '#dc2626' }}>{error}</p>}
            {msg && <p style={{ color: '#16a34a' }}>{msg}</p>}
            <button type="submit" style={{ marginTop: 12, width: '100%', padding: 10, background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
              إضافة
            </button>
          </form>
        )}

        <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
          {!isAdmin && error && <p style={{ color: '#dc2626' }}>{error}</p>}
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'right', borderBottom: '2px solid #e2e8f0' }}>
                <th>الاسم</th>
                <th>التخصص</th>
                <th>مدة الكشف</th>
                <th>مواعيد الشغل</th>
              </tr>
            </thead>
            <tbody>
              {doctors.map((d) => (
                <tr key={d.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td>{d.user.fullName}</td>
                  <td>{d.specialization}</td>
                  <td>{d.slotMinutes} دقيقة</td>
                  <td>
                    {d.schedules.map((s) => (
                      <div key={s.id}>
                        {days[s.dayOfWeek]}: {s.startTime.slice(0, 5)} - {s.endTime.slice(0, 5)}
                      </div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {doctors.length === 0 && <p>لا يوجد أطباء</p>}
        </section>
      </main>
    </div>
  );
}