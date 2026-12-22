import ProfileBox from './ProfileBox';
import { useEffect, useState } from 'react';
import type { CSSProperties, FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Visit {
  id: string; patientId: string; fullName: string; mrn: string; type: string; triage: number | null;
  complaint: string; bp: string | null; pulse: number | null; temp: string | null; spo2: number | null;
  diagnosis: string | null; treatment: string | null; status: string; createdAt: string;
  clinicName: string | null;
}

interface ClinicOpt { id: string; name: string; isActive: boolean }

/* ---------- ستايلات مشتركة ---------- */
const card: CSSProperties = { background: 'white', borderRadius: 14, padding: 18, boxShadow: '0 1px 3px rgba(15,23,42,.08)' };
const input: CSSProperties = { padding: '9px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 14, background: 'white', fontFamily: 'inherit' };
const btnPrimary: CSSProperties = { padding: '9px 18px', border: 'none', borderRadius: 8, background: '#2563eb', color: 'white', fontWeight: 600, cursor: 'pointer', fontSize: 14 };
const btnGhost: CSSProperties = { padding: '8px 14px', border: '1px solid #cbd5e1', borderRadius: 8, background: 'white', color: '#334155', cursor: 'pointer', fontSize: 13 };
const label: CSSProperties = { display: 'grid', gap: 4, fontSize: 12, color: '#64748b', fontWeight: 600 };

const triageColor: Record<number, { bg: string; fg: string }> = {
  1: { bg: '#fee2e2', fg: '#b91c1c' },
  2: { bg: '#ffedd5', fg: '#c2410c' },
  3: { bg: '#fef3c7', fg: '#a16207' },
  4: { bg: '#dcfce7', fg: '#15803d' },
  5: { bg: '#e2e8f0', fg: '#475569' },
};

function Badge({ text, bg, fg }: { text: string; bg: string; fg: string }) {
  return (
    <span style={{ background: bg, color: fg, padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>
      {text}
    </span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px dashed #e2e8f0' }}>
      <div style={{ fontWeight: 700, fontSize: 13, color: '#334155', marginBottom: 8 }}>{title}</div>
      {children}
    </div>
  );
}

function Vital({ name, value }: { name: string; value: string }) {
  return (
    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '8px 12px', minWidth: 110 }}>
      <div style={{ fontSize: 11, color: '#64748b' }}>{name}</div>
      <div style={{ fontWeight: 700, fontSize: 15 }}>{value}</div>
    </div>
  );
}

export default function Visits() {
  const { user } = useAuth();
  const role = user?.role ?? '';
  const [visits, setVisits] = useState<Visit[]>([]);
  const [patients, setPatients] = useState<{ id: string; mrn: string; fullName: string }[]>([]);
  const [filter, setFilter] = useState('');
  const [clinics, setClinics] = useState<ClinicOpt[]>([]);
  const [clinicFilter, setClinicFilter] = useState('');
  const [type, setType] = useState('clinic');
  const [msg, setMsg] = useState('');
  const [openId, setOpenId] = useState('');
  const [drugs, setDrugs] = useState<{ id: string; name: string }[]>([]);

  const load = () => api.get('/visits', { params: { patientId: filter || undefined, clinicId: clinicFilter || undefined } })
    .then((r) => setVisits(r.data)).catch(() => setMsg('تعذّر التحميل'));
  useEffect(() => { load(); }, [filter, clinicFilter]);
  useEffect(() => { api.get('/clinics').then((r) => setClinics((r.data as ClinicOpt[]).filter((c) => c.isActive))).catch(() => undefined); }, []);
  useEffect(() => { api.get('/drugs/stock').then((r) => setDrugs(r.data)).catch(() => undefined); }, []);
  useEffect(() => { api.get('/patients').then((r) => setPatients(r.data)).catch(() => undefined); }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(''), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  async function send(e: FormEvent<HTMLFormElement>, method: 'post' | 'patch', url: string) {
    e.preventDefault();
    const form = e.currentTarget;
    const data: Record<string, string | number> = {};
    new FormData(form).forEach((v, k) => {
      if (v !== '') data[k] = ['triage', 'pulse', 'temp', 'spo2', 'quantity'].includes(k) ? Number(v) : String(v);
    });
    try {
      await api.request({ method, url, data });
      form.reset();
      setMsg('تم الحفظ');
      load();
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      setMsg(Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ'));
    }
  }

  const waiting = visits.filter((v) => v.status !== 'done').length;
  const emergencies = visits.filter((v) => v.type === 'emergency' && v.status !== 'done').length;
  const done = visits.filter((v) => v.status === 'done').length;
  const filteredPatient = patients.find((p) => p.id === filter);
  const canVitals = role !== 'receptionist';
  const canDoctor = role === 'doctor' || role === 'admin';

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 18 }}>العيادات والطوارئ</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ maxWidth: 1100, margin: '0 auto', padding: 24, display: 'grid', gap: 16 }}>
        {msg && (
          <div style={{
            padding: '10px 16px', borderRadius: 10, fontWeight: 600,
            background: msg.startsWith('تم') ? '#dcfce7' : '#fee2e2',
            color: msg.startsWith('تم') ? '#15803d' : '#b91c1c',
          }}>{msg}</div>
        )}

        {/* ملخص سريع */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
          <div style={{ ...card, borderTop: '4px solid #f59e0b' }}>
            <div style={{ color: '#64748b', fontSize: 13 }}>في الانتظار</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{waiting}</div>
          </div>
          <div style={{ ...card, borderTop: '4px solid #dc2626' }}>
            <div style={{ color: '#64748b', fontSize: 13 }}>طوارئ نشطة</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: emergencies ? '#dc2626' : undefined }}>{emergencies}</div>
          </div>
          <div style={{ ...card, borderTop: '4px solid #16a34a' }}>
            <div style={{ color: '#64748b', fontSize: 13 }}>تم الكشف</div>
            <div style={{ fontSize: 28, fontWeight: 800 }}>{done}</div>
          </div>
        </div>

        {/* تسجيل زيارة */}
        <form onSubmit={(e) => send(e, 'post', '/visits')} style={card}>
          <h3 style={{ margin: '0 0 14px' }}>تسجيل زيارة جديدة</h3>

          <input type="hidden" name="type" value={type} />
          <div style={{ display: 'inline-flex', background: '#f1f5f9', borderRadius: 10, padding: 4, marginBottom: 14 }}>
            {[['clinic', 'عيادة'], ['emergency', 'طوارئ']].map(([val, text]) => (
              <button
                key={val}
                type="button"
                onClick={() => setType(val)}
                style={{
                  padding: '8px 26px', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: 14,
                  background: type === val ? (val === 'emergency' ? '#dc2626' : '#2563eb') : 'transparent',
                  color: type === val ? 'white' : '#475569',
                }}
              >{text}</button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, alignItems: 'end' }}>
            <label style={label}>المريض
              <select name="patientId" required style={input}>
                <option value="">اختار المريض</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.mrn} - {p.fullName}</option>)}
              </select>
            </label>

            {type === 'clinic' && (
              <label style={label}>العيادة
                <select name="clinicId" required style={input}>
                  <option value="">اختار العيادة</option>
                  {clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            )}

            {type === 'emergency' && (
              <label style={label}>درجة الفرز
                <select name="triage" defaultValue={3} style={input}>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>فرز {n}{n === 1 ? ' (حرج)' : ''}</option>)}
                </select>
              </label>
            )}

            <label style={{ ...label, gridColumn: 'span 2' }}>الشكوى
              <input name="complaint" placeholder="اكتب شكوى المريض" required style={input} />
            </label>

            <button style={{ ...btnPrimary, background: type === 'emergency' ? '#dc2626' : '#2563eb', height: 40 }}>تسجيل الزيارة</button>
          </div>
        </form>

        {/* الفلاتر */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <strong>الزيارات</strong>
          <select value={clinicFilter} onChange={(e) => setClinicFilter(e.target.value)} style={input}>
            <option value="">كل العيادات</option>
            {clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {filter && (
            <span style={{ background: '#dbeafe', color: '#1d4ed8', padding: '6px 12px', borderRadius: 999, fontSize: 13, display: 'inline-flex', gap: 8, alignItems: 'center' }}>
              تاريخ: {filteredPatient?.fullName ?? 'المريض'}
              <button onClick={() => setFilter('')} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#1d4ed8', fontWeight: 800 }}>✕</button>
            </span>
          )}
        </div>

        {/* قايمة الزيارات */}
        <div style={{ display: 'grid', gap: 10 }}>
          {visits.length === 0 && (
            <div style={{ ...card, textAlign: 'center', color: '#64748b', padding: 40 }}>مفيش زيارات</div>
          )}

          {visits.map((v) => {
            const isDone = v.status === 'done';
            const isEmergency = v.type === 'emergency';
            const open = openId === v.id;
            const accent = isDone ? '#16a34a' : isEmergency ? '#dc2626' : '#f59e0b';
            const tri = v.triage ? triageColor[v.triage] : undefined;

            return (
              <div key={v.id} style={{ ...card, padding: 0, borderRight: `6px solid ${accent}`, overflow: 'hidden' }}>
                <div
                  onClick={() => setOpenId(open ? '' : v.id)}
                  style={{ padding: '14px 18px', display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', cursor: 'pointer', alignItems: 'center' }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>
                      {v.fullName} <span style={{ color: '#64748b', fontWeight: 400, fontSize: 13 }}>#{v.mrn}</span>
                    </div>
                    <div style={{ color: '#475569', marginTop: 4 }}>{v.complaint}</div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    {isEmergency
                      ? <Badge text="طوارئ" bg="#fee2e2" fg="#b91c1c" />
                      : <Badge text={v.clinicName ? `عيادة ${v.clinicName}` : 'عيادة'} bg="#dbeafe" fg="#1d4ed8" />}
                    {isEmergency && tri && <Badge text={`فرز ${v.triage}`} bg={tri.bg} fg={tri.fg} />}
                    {isDone
                      ? <Badge text="تم الكشف" bg="#dcfce7" fg="#15803d" />
                      : <Badge text="في الانتظار" bg="#fef3c7" fg="#a16207" />}
                    <span style={{ color: '#64748b', fontSize: 12 }}>{new Date(v.createdAt).toLocaleString('ar-EG')}</span>
                    <span style={{ color: '#94a3b8' }}>{open ? '▲' : '▼'}</span>
                  </div>
                </div>

                {open && (
                  <div style={{ padding: '4px 18px 18px', background: '#fcfdff', borderTop: '1px solid #e2e8f0' }}>
                    <Section title="العلامات الحيوية">
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                        <Vital name="الضغط" value={v.bp ?? '—'} />
                        <Vital name="النبض" value={v.pulse != null ? String(v.pulse) : '—'} />
                        <Vital name="الحرارة" value={v.temp != null ? String(v.temp) : '—'} />
                        <Vital name="الأكسجين" value={v.spo2 != null ? `${v.spo2}%` : '—'} />
                      </div>
                    </Section>

                    {v.diagnosis && (
                      <Section title="نتيجة الكشف">
                        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: 12, lineHeight: 1.8 }}>
                          <div><strong>التشخيص:</strong> {v.diagnosis}</div>
                          <div><strong>العلاج:</strong> {v.treatment}</div>
                        </div>
                      </Section>
                    )}

                    <div style={{ marginTop: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button onClick={() => setFilter(v.patientId)} style={btnGhost}>تاريخ المريض</button>
                    </div>

                    {canVitals && (
                      <div style={{ marginTop: 12 }}>
                        <ProfileBox patientId={v.patientId} />
                      </div>
                    )}

                    {!isDone && canVitals && (
                      <Section title="تسجيل العلامات الحيوية">
                        <form onSubmit={(e) => send(e, 'patch', `/visits/${v.id}/vitals`)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                          <input name="bp" placeholder="الضغط 120/80" style={input} />
                          <input name="pulse" type="number" placeholder="النبض" style={{ ...input, width: 100 }} />
                          <input name="temp" type="number" step="0.1" placeholder="الحرارة" style={{ ...input, width: 100 }} />
                          <input name="spo2" type="number" placeholder="الأكسجين %" style={{ ...input, width: 110 }} />
                          <button style={btnPrimary}>حفظ العلامات</button>
                        </form>
                      </Section>
                    )}

                    {!isDone && canDoctor && (
                      <Section title="وصف دواء">
                        <form onSubmit={(e) => send(e, 'post', `/visits/${v.id}/prescribe`)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                          <select name="drugId" required style={{ ...input, minWidth: 200 }}>
                            <option value="">اختار الدواء</option>
                            {drugs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                          </select>
                          <input name="quantity" type="number" min={1} placeholder="الكمية" required style={{ ...input, width: 90 }} />
                          <input name="instructions" placeholder="الجرعة" style={{ ...input, minWidth: 180 }} />
                          <button style={btnPrimary}>وصف دواء</button>
                        </form>
                      </Section>
                    )}

                    {!isDone && canDoctor && (
                      <Section title="إنهاء الكشف">
                        <form onSubmit={(e) => send(e, 'patch', `/visits/${v.id}/close`)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                          <input name="diagnosis" placeholder="التشخيص" required style={{ ...input, minWidth: 220 }} />
                          <input name="treatment" placeholder="العلاج" required style={{ ...input, minWidth: 220 }} />
                          <button style={{ ...btnPrimary, background: '#16a34a' }}>إنهاء الكشف</button>
                        </form>
                      </Section>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
