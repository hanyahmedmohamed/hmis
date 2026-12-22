import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Surgery {
  id: string;
  procedure: string;
  startsAt: string;
  endsAt: string;
  anesthesia: 'none' | 'local' | 'spinal' | 'general';
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  checkIdentity: boolean;
  checkConsent: boolean;
  checkFasting: boolean;
  checkSiteMarked: boolean;
  notes: string | null;
  patient: { fullName: string; mrn: string };
  surgeon: { user?: { fullName: string }; specialization: string };
  theatre: { name: string };
}
interface Theatre { id: string; name: string; status: string }
interface Patient { id: string; mrn: string; fullName: string }
interface Doctor { id: string; user?: { fullName: string }; specialization: string }

const statusNames = { scheduled: 'مجدولة', in_progress: 'جارية', completed: 'تمت', cancelled: 'ملغية' };
const anesNames = { none: 'بدون', local: 'موضعي', spinal: 'نخاعي', general: 'عام' };
const checks = [
  ['checkIdentity', 'هوية المريض'],
  ['checkConsent', 'الموافقة'],
  ['checkFasting', 'الصيام'],
  ['checkSiteMarked', 'علامة الموضع'],
] as const;
const input = { padding: 8, width: '100%', boxSizing: 'border-box' as const };
const btn = { padding: 10, background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer', width: '100%', marginTop: 8 };

function errorText(err: unknown) {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
}

export default function SurgeryPage() {
  const { user } = useAuth();
  const role = user?.role;
  const isAdmin = role === 'admin';
  const canBook = isAdmin || role === 'doctor';
  const canCheck = canBook || role === 'nurse';

  const [list, setList] = useState<Surgery[]>([]);
  const [theatres, setTheatres] = useState<Theatre[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [thName, setThName] = useState('');
  const [patientId, setPatientId] = useState('');
  const [surgeonId, setSurgeonId] = useState('');
  const [theatreId, setTheatreId] = useState('');
  const [procedure, setProcedure] = useState('');
  const [date, setDate] = useState('');
  const [from, setFrom] = useState('08:00');
  const [to, setTo] = useState('10:00');
  const [anesthesia, setAnesthesia] = useState('general');
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function load() {
    const get = async <T,>(url: string, set: (d: T) => void) => {
      try {
        const res = await api.get(url);
        set(res.data as T);
      } catch {
        setError(`تعذّر تحميل ${url}`);
      }
    };
    setError('');
    await Promise.all([
      get<Surgery[]>('/surgeries', setList),
      get<Theatre[]>('/theatres', setTheatres),
      canBook ? get<Patient[]>('/patients', setPatients) : Promise.resolve(),
      canBook ? get<Doctor[]>('/doctors', setDoctors) : Promise.resolve(),
    ]);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setError('');
    setMsg('');
    try {
      await fn();
      setMsg(ok);
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  function addTheatre(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      await api.post('/theatres', { name: thName });
      setThName('');
    }, 'تم إضافة الغرفة');
  }

  function book(e: FormEvent) {
    e.preventDefault();
    run(
      () =>
        api.post('/surgeries', {
          patientId,
          surgeonId,
          theatreId,
          procedure,
          startsAt: new Date(`${date}T${from}:00`).toISOString(),
          endsAt: new Date(`${date}T${to}:00`).toISOString(),
          anesthesia,
        }),
      'تم حجز العملية',
    );
  }

  const fmt = (iso: string) => new Date(iso).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>غرف العمليات</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24, gridTemplateColumns: canBook ? '1fr 2fr' : '1fr' }}>
        {canBook && (
          <div style={{ display: 'grid', gap: 12, alignSelf: 'start' }}>
            {isAdmin && (
              <form onSubmit={addTheatre} style={{ background: 'white', padding: 20, borderRadius: 12 }}>
                <h3 style={{ marginTop: 0 }}>غرفة جديدة</h3>
                <input style={input} placeholder="اسم الغرفة" value={thName} onChange={(e) => setThName(e.target.value)} required minLength={2} />
                <button style={btn}>إضافة</button>
              </form>
            )}
            <form onSubmit={book} style={{ background: 'white', padding: 20, borderRadius: 12 }}>
              <h3 style={{ marginTop: 0 }}>حجز عملية</h3>
              <select style={input} value={patientId} onChange={(e) => setPatientId(e.target.value)} required>
                <option value="">المريض</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.mrn} - {p.fullName}</option>)}
              </select>
              <select style={{ ...input, marginTop: 6 }} value={surgeonId} onChange={(e) => setSurgeonId(e.target.value)} required>
                <option value="">الجرّاح</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.user?.fullName} - {d.specialization}</option>)}
              </select>
              <select style={{ ...input, marginTop: 6 }} value={theatreId} onChange={(e) => setTheatreId(e.target.value)} required>
                <option value="">الغرفة</option>
                {theatres.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <input style={{ ...input, marginTop: 6 }} placeholder="نوع العملية" value={procedure} onChange={(e) => setProcedure(e.target.value)} required minLength={3} />
              <input style={{ ...input, marginTop: 6 }} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <input style={input} type="time" value={from} onChange={(e) => setFrom(e.target.value)} required />
                <input style={input} type="time" value={to} onChange={(e) => setTo(e.target.value)} required />
              </div>
              <select style={{ ...input, marginTop: 6 }} value={anesthesia} onChange={(e) => setAnesthesia(e.target.value)}>
                {Object.entries(anesNames).map(([k, v]) => <option key={k} value={k}>تخدير: {v}</option>)}
              </select>
              <button style={btn}>حجز</button>
            </form>
            {error && <p style={{ color: '#dc2626' }}>{error}</p>}
            {msg && <p style={{ color: '#16a34a' }}>{msg}</p>}
          </div>
        )}

        <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
          <h3 style={{ marginTop: 0 }}>العمليات</h3>
          {!canBook && error && <p style={{ color: '#dc2626' }}>{error}</p>}
          {list.map((s) => (
            <div key={s.id} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <strong>{s.procedure} - {s.patient.fullName}</strong>
                <span>{statusNames[s.status]}</span>
              </div>
              <p style={{ margin: '6px 0', color: '#475569' }}>
                {s.theatre.name} | {s.surgeon.user?.fullName ?? s.surgeon.specialization} | {fmt(s.startsAt)} ← {fmt(s.endsAt)} | تخدير: {anesNames[s.anesthesia]}
              </p>

              {s.status === 'scheduled' && (
                <div>
                  {checks.map(([key, label]) => (
                    <label key={key} style={{ marginInlineEnd: 12 }}>
                      <input
                        type="checkbox"
                        disabled={!canCheck}
                        checked={s[key]}
                        onChange={(e) =>
                          run(
                            () =>
                              api.patch(`/surgeries/${s.id}/checklist`, {
                                checkIdentity: s.checkIdentity,
                                checkConsent: s.checkConsent,
                                checkFasting: s.checkFasting,
                                checkSiteMarked: s.checkSiteMarked,
                                [key]: e.target.checked,
                              }),
                            'تم تحديث القائمة',
                          )
                        }
                      />{' '}
                      {label}
                    </label>
                  ))}
                </div>
              )}

              {canBook && s.status === 'scheduled' && (
                <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                  <button onClick={() => run(() => api.patch(`/surgeries/${s.id}/start`), 'بدأت العملية')}>بدء</button>
                  <button onClick={() => run(() => api.patch(`/surgeries/${s.id}/cancel`), 'تم الإلغاء')}>إلغاء</button>
                </div>
              )}

              {canBook && s.status === 'in_progress' && (
                <div style={{ marginTop: 8 }}>
                  <textarea style={input} placeholder="ملاحظات الجراحة" value={notes[s.id] ?? ''} onChange={(e) => setNotes({ ...notes, [s.id]: e.target.value })} />
                  <button style={btn} onClick={() => run(() => api.patch(`/surgeries/${s.id}/complete`, { notes: notes[s.id] }), 'تمت العملية')}>
                    إنهاء العملية
                  </button>
                </div>
              )}

              {s.status === 'completed' && s.notes && (
                <div style={{ background: '#f8fafc', padding: 8, borderRadius: 6, marginTop: 8 }}>
                  <strong>الملاحظات:</strong> {s.notes}
                </div>
              )}
            </div>
          ))}
          {list.length === 0 && <p>لا توجد عمليات</p>}
        </section>
      </main>
    </div>
  );
}