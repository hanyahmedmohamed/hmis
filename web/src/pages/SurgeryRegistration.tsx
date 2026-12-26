import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

type Opt = { id: string; label: string };
const input = { width: '100%', padding: 8, border: '1px solid #cbd5e1', borderRadius: 6, boxSizing: 'border-box' } as const;

// الوقت المحلي بصيغة input datetime-local
const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function Field({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return <label style={{ display: 'grid', gap: 4 }}><span>{label}{required && <b style={{ color: '#dc2626' }}> *</b>}</span>{children}</label>;
}

function Select({ name, options, required, empty = 'اختار...', defaultValue }: { name: string; options: Opt[]; required?: boolean; empty?: string; defaultValue?: string }) {
  return (
    <select key={defaultValue} name={name} required={required} defaultValue={defaultValue ?? ''} style={input}>
      <option value="">{empty}</option>
      {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
    </select>
  );
}

export default function SurgeryRegistration() {
  const [data, setData] = useState({ patients: [] as (Opt & { companyId: string | null })[], doctors: [] as Opt[], insurers: [] as Opt[], contracts: [] as Opt[], beds: [] as Opt[], operations: [] as Opt[], theatres: [] as Opt[] });
  const [patientId, setPatientId] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const errorText = (e: unknown) => {
    const m = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
    return Array.isArray(m) ? m.join('، ') : (m ?? 'حصل خطأ');
  };

  async function load() {
    try {
      const [p, d, i, s, t] = await Promise.all([api.get('/patients'), api.get('/doctors'), api.get('/insurers'), api.get('/stay/setup'), api.get('/surgery-admissions/theatres')]);
      const rooms: { id: string; name: string }[] = s.data.rooms;
      setData({
        patients: p.data.map((x: { id: string; mrn: string; fullName: string; companyId: string | null }) => ({ id: x.id, label: `${x.mrn} - ${x.fullName}`, companyId: x.companyId })),
        doctors: d.data.map((x: { id: string; specialization: string; user?: { fullName: string } }) => ({ id: x.id, label: `${x.user?.fullName ?? ''} - ${x.specialization}` })),
        insurers: i.data.map((x: { id: string; name: string; coverage: number }) => ({ id: x.id, label: `${x.name} (${x.coverage}%)` })),
        contracts: [
          ...s.data.lists.map((l: { id: string; name: string }) => ({ id: `l:${l.id}`, label: `نقدي - ${l.name}` })),
          ...s.data.companies.map((c: { id: string; name: string }) => ({ id: `c:${c.id}`, label: c.name })),
        ],
        beds: s.data.beds.filter((b: { status: string }) => b.status === 'available').map((b: { id: string; number: string; roomId: string }) => ({ id: b.id, label: `${rooms.find((r) => r.id === b.roomId)?.name} - سرير ${b.number}` })),
        operations: s.data.operations.map((o: { serviceId: string; name: string }) => ({ id: o.serviceId, label: o.name })),
        theatres: t.data.map((x: { id: string; name: string }) => ({ id: x.id, label: x.name })),
      });
    } catch (e) {
      setError(errorText(e));
    }
  }

  useEffect(() => { load(); }, []);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== '')) as Record<string, string>;
    const { contract, ...rest } = f;
    setError(''); setMsg(''); setBusy(true);
    try {
      await api.post('/surgery-admissions', {
        ...rest,
        companyId: contract.startsWith('c:') ? contract.slice(2) : undefined,
        listId: contract.startsWith('l:') ? contract.slice(2) : undefined,
        checkIn: new Date(f.checkIn).toISOString(),
        surgeryAt: new Date(f.surgeryAt).toISOString(),
        durationMinutes: Number(f.durationMinutes),
      });
      form.reset(); setPatientId('');
      setMsg('تم تسجيل المريض: الدخول وباكدج العملية وحجز أوضة العمليات');
      load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const patient = data.patients.find((p) => p.id === patientId);

  return (
    <div dir="rtl" style={{ minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>تسجيل عملية</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>
      <form onSubmit={save} style={{ maxWidth: 900, margin: '24px auto', background: 'white', padding: 24, borderRadius: 12, display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
        <Field label="المريض" required>
          <select name="patientId" required value={patientId} onChange={(e) => setPatientId(e.target.value)} style={input}>
            <option value="">اختار...</option>
            {data.patients.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
          <Link to="/patients">مريض جديد؟</Link>
        </Field>
        <Field label="محوّل من دكتور"><input name="referredBy" style={input} /></Field>
        <Field label="شركة التأمين"><Select name="insurerId" options={data.insurers} empty="بدون تأمين" /></Field>
        <Field label="التعاقد (الفئة المالية)" required><Select name="contract" options={data.contracts} required defaultValue={patient?.companyId ? `c:${patient.companyId}` : undefined} /></Field>
        <Field label="جهة العمل"><input name="employer" style={input} /></Field>
        <Field label="رقم كارنيه التأمين"><input name="cardNo" style={input} /></Field>
        <Field label="تاريخ انتهاء الكارنيه"><input name="cardExpiry" type="date" style={input} /></Field>
        <Field label="تاريخ ووقت الدخول" required><input name="checkIn" type="datetime-local" required defaultValue={localNow()} style={input} /></Field>
        <Field label="تاريخ الخروج المتوقع" required><input name="checkOut" type="date" required style={input} /></Field>
        <Field label="غرفة الإقامة" required><Select name="bedId" options={data.beds} required /></Field>
        <Field label="الطبيب (الجرّاح)" required><Select name="doctorId" options={data.doctors} required /></Field>
        <Field label="العملية" required><Select name="operationId" options={data.operations} required /></Field>
        <Field label="غرفة العمليات" required><Select name="theatreId" options={data.theatres} required /></Field>
        <Field label="تاريخ ووقت العملية" required><input name="surgeryAt" type="datetime-local" required style={input} /></Field>
        <Field label="مدة العملية (دقيقة)" required><input name="durationMinutes" type="number" min={15} max={1440} defaultValue={120} required style={input} /></Field>
        <Field label="التخدير" required>
          <select name="anesthesia" defaultValue="general" style={input}>
            <option value="general">كلي</option><option value="spinal">نصفي</option><option value="local">موضعي</option><option value="none">بدون</option>
          </select>
        </Field>
        <Field label="المرافق"><input name="accompanying" style={input} /></Field>
        <Field label="ملاحظات"><textarea name="comment" rows={2} style={input} /></Field>
        <div style={{ gridColumn: '1 / -1' }}>
          {error && <p style={{ color: '#dc2626' }}>{error}</p>}
          {msg && <p style={{ color: '#16a34a' }}>{msg}</p>}
          <button disabled={busy} style={{ width: '100%', padding: 12, background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer' }}>{busy ? 'جارٍ الحفظ...' : 'تسجيل'}</button>
        </div>
      </form>
    </div>
  );
}
