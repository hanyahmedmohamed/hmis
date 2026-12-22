import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Sched { id: string; doctorId?: string; doctor: string; specialization: string; dayOfWeek: number; startTime: string; endTime: string }
interface Clinic { id: string; name: string; isActive: boolean; schedules: Sched[] }
interface DoctorOpt { id: string; specialization: string; user?: { fullName: string } }

const days = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
// ترتيب العرض: السبت أولاً (الأرقام زي ما هي: 0 = الأحد ... 6 = السبت)
const dayOrder = [6, 0, 1, 2, 3, 4, 5];
const DEFAULT_START = '10:00';
const DEFAULT_END = '14:00';

const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

const hhmm = (t: string) => (t ?? '').slice(0, 5);

type DayRow = { on: boolean; start: string; end: string };
type Draft = Record<number, DayRow>;

function ScheduleEditor({
  clinic, doctors, onSaved, setMsg,
}: {
  clinic: Clinic;
  doctors: DoctorOpt[];
  onSaved: () => void;
  setMsg: (m: string) => void;
}) {
  const [doctorId, setDoctorId] = useState('');
  const [draft, setDraft] = useState<Draft>({});
  const [saving, setSaving] = useState(false);

  const doctor = doctors.find((d) => d.id === doctorId);

  // جداول الدكتور المختار في العيادة دي
  const mySchedules = (): Sched[] => {
    if (!doctor) return [];
    return clinic.schedules.filter((s) =>
      s.doctorId ? s.doctorId === doctor.id : s.doctor === doctor.user?.fullName,
    );
  };

  // نبني الجدول المبدئي (الأيام الموجودة تبقى متعلّم عليها)
  useEffect(() => {
    const next: Draft = {};
    const mine = mySchedules();
    for (let d = 0; d < 7; d++) {
      const first = mine.find((s) => s.dayOfWeek === d);
      next[d] = first
        ? { on: true, start: hhmm(first.startTime), end: hhmm(first.endTime) }
        : { on: false, start: DEFAULT_START, end: DEFAULT_END };
    }
    setDraft(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doctorId, clinic.schedules]);

  const setRow = (d: number, patch: Partial<DayRow>) =>
    setDraft((p) => ({ ...p, [d]: { ...p[d], ...patch } }));

  // ينسخ وقت أول يوم محدد لباقي الأيام المحددة
  function applyToChecked() {
    const firstDay = dayOrder.find((d) => draft[d]?.on);
    if (firstDay === undefined) return;
    const { start, end } = draft[firstDay];
    setDraft((p) => {
      const n: Draft = { ...p };
      for (const d of dayOrder) if (n[d].on) n[d] = { ...n[d], start, end };
      return n;
    });
  }

  async function save() {
    if (!doctor) return;
    for (const d of dayOrder) {
      const r = draft[d];
      if (r.on && (!r.start || !r.end || r.end <= r.start)) {
        setMsg(`وقت يوم ${days[d]} غلط: لازم "إلى" يكون بعد "من"`);
        return;
      }
    }

    const mine = mySchedules();
    const toDelete: Sched[] = [];
    const toCreate: number[] = [];

    for (let d = 0; d < 7; d++) {
      const existing = mine.filter((s) => s.dayOfWeek === d);
      const r = draft[d];
      if (!r.on) {
        toDelete.push(...existing);
      } else if (existing.length === 0) {
        toCreate.push(d);
      } else if (hhmm(existing[0].startTime) !== r.start || hhmm(existing[0].endTime) !== r.end) {
        toDelete.push(existing[0]);
        toCreate.push(d);
      }
    }

    if (toDelete.length === 0 && toCreate.length === 0) {
      setMsg('مفيش تغييرات للحفظ');
      return;
    }

    setSaving(true);
    try {
      // طلب واحد: كله ينجح أو كله يتلغي، فمفيش جدول بيضيع لو حصل خطأ في النص
      await api.post(`/clinics/${clinic.id}/schedules/batch`, {
        doctorId: doctor.id,
        deleteIds: toDelete.map((s) => s.id),
        create: toCreate.map((d) => ({ dayOfWeek: d, startTime: draft[d].start, endTime: draft[d].end })),
      });
      setMsg('تم حفظ جدول الدكتور');
    } catch (err) {
      setMsg(errMsg(err));
    } finally {
      setSaving(false);
      onSaved();
    }
  }

  return (
    <div style={{ marginTop: 14, padding: 12, border: '1px solid #e2e8f0', borderRadius: 10 }}>
      <h4 style={{ margin: '0 0 8px' }}>تحديد جدول دكتور</h4>
      <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} style={{ padding: 6, minWidth: 260 }}>
        <option value="">اختار الدكتور</option>
        {doctors.map((d) => (
          <option key={d.id} value={d.id}>{d.user?.fullName} - {d.specialization}</option>
        ))}
      </select>

      {doctor && (
        <>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10, textAlign: 'right' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e2e8f0' }}>
                <th style={{ width: 60 }}>يحضر؟</th><th>اليوم</th><th>من</th><th>إلى</th>
              </tr>
            </thead>
            <tbody>
              {dayOrder.map((d) => {
                const r = draft[d];
                if (!r) return null;
                return (
                  <tr key={d} style={{ borderBottom: '1px solid #e2e8f0', opacity: r.on ? 1 : 0.55 }}>
                    <td>
                      <input
                        type="checkbox"
                        checked={r.on}
                        onChange={(e) => setRow(d, { on: e.target.checked })}
                        style={{ width: 18, height: 18 }}
                      />
                    </td>
                    <td>{days[d]}</td>
                    <td>
                      <input type="time" value={r.start} disabled={!r.on} onChange={(e) => setRow(d, { start: e.target.value })} />
                    </td>
                    <td>
                      <input type="time" value={r.end} disabled={!r.on} onChange={(e) => setRow(d, { end: e.target.value })} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
            <button onClick={save} disabled={saving} style={{ padding: '8px 18px' }}>
              {saving ? 'جاري الحفظ...' : 'حفظ الجدول'}
            </button>
            <button type="button" onClick={applyToChecked} style={{ padding: '8px 12px' }}>
              نفس وقت أول يوم لكل الأيام المحددة
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export default function Clinics() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [doctors, setDoctors] = useState<DoctorOpt[]>([]);
  const [msg, setMsg] = useState('');

  const load = () => api.get('/clinics').then((r) => setClinics(r.data)).catch(() => setMsg('تعذّر تحميل العيادات'));
  useEffect(() => {
    load();
    api.get('/doctors').then((r) => setDoctors(r.data)).catch(() => undefined);
  }, []);

  async function addClinic(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get('name') ?? '').trim();
    try {
      await api.post('/clinics', { name });
      form.reset();
      setMsg('تم إضافة العيادة');
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  async function toggle(c: Clinic) {
    try {
      await api.patch(`/clinics/${c.id}`, { isActive: !c.isActive });
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  async function removeSchedule(id: string) {
    if (!confirm('حذف الجدول؟ المواعيد المحجوزة بالفعل مش هتتلغي.')) return;
    try {
      await api.delete(`/clinics/schedules/${id}`);
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>العيادات وجداول الأطباء</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 16 }}>
        {msg && <p style={{ color: '#2563eb', margin: 0 }}>{msg}</p>}

        {isAdmin && (
          <form onSubmit={addClinic} style={{ background: 'white', padding: 16, borderRadius: 12 }}>
            <h3 style={{ marginTop: 0 }}>إضافة عيادة</h3>
            <input name="name" placeholder="اسم العيادة (مثلاً: عيادة الباطنة)" required style={{ padding: 8, minWidth: 260 }} />
            <button style={{ marginRight: 8, padding: '8px 16px' }}>إضافة</button>
          </form>
        )}

        {clinics.map((c) => (
          <section key={c.id} style={{ background: 'white', padding: 16, borderRadius: 12, opacity: c.isActive ? 1 : 0.6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>{c.name}{!c.isActive && ' (موقوفة)'}</h3>
              {isAdmin && <button onClick={() => toggle(c)}>{c.isActive ? 'إيقاف' : 'تفعيل'}</button>}
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8, textAlign: 'right' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #e2e8f0' }}>
                  <th>اليوم</th><th>الدكتور</th><th>التخصص</th><th>من</th><th>إلى</th>{isAdmin && <th></th>}
                </tr>
              </thead>
              <tbody>
                {c.schedules.map((s) => (
                  <tr key={s.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td>{days[s.dayOfWeek]}</td><td>{s.doctor}</td><td>{s.specialization}</td>
                    <td>{s.startTime}</td><td>{s.endTime}</td>
                    {isAdmin && (
                      <td><button onClick={() => removeSchedule(s.id)} style={{ color: '#dc2626' }}>حذف</button></td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {c.schedules.length === 0 && <p>مفيش جداول للعيادة دي لسه</p>}

            {isAdmin && c.isActive && (
              <ScheduleEditor clinic={c} doctors={doctors} onSaved={load} setMsg={setMsg} />
            )}
          </section>
        ))}
        {clinics.length === 0 && <p>لا توجد عيادات</p>}
      </main>
    </div>
  );
}
