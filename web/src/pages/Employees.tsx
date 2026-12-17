import LeaveBox from './LeaveBox';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Day { dayOfWeek: number; startTime: string; endTime: string; graceMinutes: number }
interface Employee {
  id: string; code: string; fullName: string; department: string; jobTitle: string;
  isActive: boolean; overtimeEnabled: boolean; schedule: Day[];
}

const dayNames = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const empty = { code: '', fullName: '', department: '', jobTitle: '' };
const labels = { code: 'الكود', fullName: 'الاسم', department: 'القسم', jobTitle: 'الوظيفة' };
const box = { background: 'white', padding: 20, borderRadius: 12 };
const row = { display: 'flex', gap: 10, flexWrap: 'wrap' as const, alignItems: 'center' };

export default function Employees() {
  const { can } = useAuth();
  const canManage = can('employees.manage');
  const canSchedule = can('schedule.manage');
  const [list, setList] = useState<Employee[]>([]);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [days, setDays] = useState<Day[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function act(fn: () => Promise<unknown>, ok = '') {
    setError(''); setMsg('');
    try {
      await fn();
      setList((await api.get('/employees')).data);
      setMsg(ok);
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      setError(Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ'));
    }
  }

  useEffect(() => { act(async () => undefined); }, []);

  function add(e: FormEvent) {
    e.preventDefault();
    act(async () => { await api.post('/employees', form); setForm(empty); }, 'تمت الإضافة');
  }

  function openSchedule(emp: Employee) {
    setEditing(emp);
    setDays(emp.schedule.map((d) => ({
      dayOfWeek: d.dayOfWeek, graceMinutes: d.graceMinutes,
      startTime: d.startTime.slice(0, 5), endTime: d.endTime.slice(0, 5),
    })));
  }

  const toggle = (dayOfWeek: number, on: boolean) =>
    setDays(on
      ? [...days, { dayOfWeek, startTime: '08:00', endTime: '16:00', graceMinutes: 15 }]
      : days.filter((d) => d.dayOfWeek !== dayOfWeek));

  const change = (dayOfWeek: number, patch: Partial<Day>) =>
    setDays(days.map((d) => (d.dayOfWeek === dayOfWeek ? { ...d, ...patch } : d)));

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>الموظفين</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>
      <main style={{ padding: 24, display: 'grid', gap: 20 }}>
        {error && <p style={{ color: '#dc2626', margin: 0 }}>{error}</p>}
        {msg && <p style={{ color: '#16a34a', margin: 0 }}>{msg}</p>}

        {canManage && (
          <form onSubmit={add} style={{ ...box, ...row }}>
            {(Object.keys(empty) as (keyof typeof empty)[]).map((k) => (
              <input key={k} placeholder={labels[k]} value={form[k]} required
                onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
            ))}
            <button type="submit">إضافة موظف</button>
          </form>
        )}

        {editing && (
          <section style={box}>
            <h3>وردية {editing.fullName}</h3>
            {dayNames.map((name, i) => {
              const d = days.find((x) => x.dayOfWeek === i);
              return (
                <div key={name} style={{ ...row, marginBottom: 8 }}>
                  <label style={{ width: 90 }}>
                    <input type="checkbox" checked={!!d} onChange={(e) => toggle(i, e.target.checked)} /> {name}
                  </label>
                  {d && (
                    <>
                      من <input type="time" value={d.startTime} onChange={(e) => change(i, { startTime: e.target.value })} />
                      إلى <input type="time" value={d.endTime} onChange={(e) => change(i, { endTime: e.target.value })} />
                      سماح (د) <input type="number" min={0} max={120} value={d.graceMinutes} style={{ width: 70 }}
                        onChange={(e) => change(i, { graceMinutes: Number(e.target.value) })} />
                    </>
                  )}
                </div>
              );
            })}
            <div style={row}>
              <button onClick={() => act(async () => {
                await api.patch(`/employees/${editing.id}/schedule`, { days });
                setEditing(null);
              }, 'تم حفظ الوردية')}>حفظ الوردية</button>
              <button onClick={() => setEditing(null)}>إلغاء</button>
            </div>
          </section>
        )}

        {canManage && <LeaveBox employees={list} />}

        <section style={{ ...box, overflowX: 'auto' }}>
          <table style={{ width: '100%', textAlign: 'right' }}>
            <thead>
              <tr><th>الكود</th><th>الاسم</th><th>القسم</th><th>الوظيفة</th><th>الإضافي</th><th>الحالة</th><th></th></tr>
            </thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.id}>
                  <td>{e.code}</td><td>{e.fullName}</td><td>{e.department}</td><td>{e.jobTitle}</td>
                  <td>
                    <input type="checkbox" checked={e.overtimeEnabled} disabled={!canManage}
                      onChange={(ev) => act(() => api.patch(`/employees/${e.id}/overtime`, { enabled: ev.target.checked }))} />
                  </td>
                  <td>{e.isActive ? 'مفعّل' : 'موقوف'}</td>
                  <td style={row}>
                    {canSchedule && <button onClick={() => openSchedule(e)}>الوردية</button>}
                    {canManage && (
                      <button onClick={() => act(() => api.patch(`/employees/${e.id}/active`, { isActive: !e.isActive }))}>
                        {e.isActive ? 'إيقاف' : 'تفعيل'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>
    </div>
  );
}

