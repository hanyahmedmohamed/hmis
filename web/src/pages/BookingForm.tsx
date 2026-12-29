import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Named { id: string; name: string }
interface Slot { clinicId: string; doctorId: string; dayOfWeek: number; start: string; end: string; doctor: string; slotMinutes: number }
interface Options { patients: (Named & { companyId: string | null })[]; clinics: Named[]; schedules: Slot[]; insurers: Named[]; companies: (Named & { isCash: boolean })[]; clinicServices: (Named & { clinicId: string })[] }

export const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

const empty = () => ({
  patientId: '', clinicId: '', date: today(), shift: '', referrer: '', doctorId: '', visitTypeId: '', time: '', present: '',
  insurerId: '', companyId: '', employer: '', cardNo: '', cardExpiry: '', fee: '0', notes: '', copayPct: '',
});
type Values = ReturnType<typeof empty>;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label style={{ display: 'grid', gap: 4 }}>{label}{children}</label>;
}

export default function BookingForm({ mode, onSaved }: { mode: 'call' | 'clinic'; onSaved: () => void }) {
  const [opt, setOpt] = useState<Options>({ patients: [], clinics: [], schedules: [], insurers: [], companies: [], clinicServices: [] });
  const [price, setPrice] = useState<{ fee: number; patientFee: number } | null>(null);
  const [v, setV] = useState<Values>(empty);
  const [taken, setTaken] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const call = mode === 'call';
  const { can } = useAuth();
  const canCopay = can('screen.edit-copay');
  const [version, setVersion] = useState(0);
  const company = opt.companies.find((c) => c.id === v.companyId);

  useEffect(() => { api.get('/booking/options').then((r) => setOpt(r.data)).catch((e) => setMsg(errMsg(e))); }, [version]);
  useEffect(() => {
    setTaken([]);
    if (call && v.doctorId && v.date) api.get('/booking/taken', { params: { doctorId: v.doctorId, date: v.date } }).then((r) => setTaken(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [call, v.doctorId, v.date]);

  useEffect(() => {
    setPrice(null);
    if (!v.clinicId || !v.visitTypeId || !v.companyId) return;
    let stale = false;
    api.get('/booking/price', { params: { clinicId: v.clinicId, visitTypeId: v.visitTypeId, companyId: v.companyId, copayPct: v.copayPct || undefined } })
      .then((r) => { if (!stale) { setPrice(r.data); setMsg(''); } })
      .catch((e) => { if (!stale) setMsg(errMsg(e)); });
    return () => { stale = true; };
  }, [v.clinicId, v.visitTypeId, v.companyId, v.copayPct, version]);

  const set = (k: keyof Values, value: string) => setV((old) => ({
    ...old,
    [k]: value,
    // تغيير العيادة أو التاريخ بيمسح اللي مبني عليهم
    ...(k === 'clinicId' || k === 'date' ? { shift: '', doctorId: '', time: '' } : {}),
    ...(k === 'clinicId' ? { visitTypeId: '' } : {}),
    ...(k === 'shift' ? { doctorId: '', time: '' } : {}),
    ...(k === 'doctorId' ? { time: '' } : {}),
    ...(k === 'patientId' ? { companyId: opt.patients.find((p) => p.id === value)?.companyId ?? '', copayPct: '' } : {}),
    ...(k === 'companyId' ? { copayPct: '' } : {}),
  }));

  const day = v.date ? new Date(`${v.date}T12:00:00`).getDay() : -1;
  const slots = opt.schedules.filter((s) => s.clinicId === v.clinicId && s.dayOfWeek === day);
  const shifts = [...new Set(slots.map((s) => `${s.start}-${s.end}`))];
  const doctors = slots.filter((s) => `${s.start}-${s.end}` === v.shift);
  const slot = doctors.find((s) => s.doctorId === v.doctorId);
  const times: string[] = [];
  if (slot) {
    for (let m = toMin(slot.start); m + slot.slotMinutes <= toMin(slot.end); m += slot.slotMinutes) {
      if (!taken.includes(toTime(m))) times.push(toTime(m));
    }
  }
  const types = opt.clinicServices.filter((c) => c.clinicId === v.clinicId);

  async function updateContract() {
    const who = opt.patients.find((p) => p.id === v.patientId)?.name;
    const pct = v.copayPct === '' ? 'حسب العقد' : `${v.copayPct}%`;
    if (!window.confirm(`تحديث تعاقد ${who}\nالتعاقد: ${company?.name}\nالتحمّل: ${pct}\nهيتطبق على كل المفتوح للمريض. متأكد؟`)) return;
    setMsg('');
    setSaving(true);
    try {
      const { data: r } = await api.patch(`/booking/contract/${v.patientId}`, { companyId: v.companyId, ...(v.copayPct === '' ? {} : { copayPct: Number(v.copayPct) }) });
      setMsg(`تم تحديث التعاقد. اتعاد تسعير ${r.repriced} خدمة${r.appointments ? ` و${r.appointments} موعد` : ''}${r.admission ? ' وحساب الإقامة' : ''}`
        + `${r.paid ? `. فيه ${r.paid} بند مدفوع بإيصال فضل زي ما هو` : ''}${r.invoiced ? `. فيه ${r.invoiced} بند في فاتورة فضل زي ما هو` : ''}`);
      setVersion((n) => n + 1);
      onSaved();
    } catch (err) { setMsg(errMsg(err)); } finally { setSaving(false); }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setMsg('');
    setSaving(true);
    const body: Record<string, unknown> = { ...v };
    delete body.fee;
    Object.keys(body).forEach((k) => { if (body[k] === '' || body[k] === 'none') delete body[k]; });
    if (call) delete body.present;
    else { delete body.time; body.present = v.present === 'yes'; }
    try {
      await api.post(call ? '/booking/appointment' : '/booking/visit', body);
      setV(empty());
      setMsg(call ? 'تم حجز الموعد' : 'تم تسجيل الزيارة');
      onSaved();
    } catch (err) { setMsg(errMsg(err)); } finally { setSaving(false); }
  }

  const input = (k: keyof Values, label: string, props: Record<string, unknown> = {}) => (
    <Field label={label}><input value={v[k]} onChange={(e) => set(k, e.target.value)} {...props} /></Field>
  );
  const select = (k: keyof Values, label: string, options: [string, string][], required = true) => (
    <Field label={label}>
      <select value={v[k]} onChange={(e) => set(k, e.target.value)} required={required}>
        <option value="">اختار</option>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </Field>
  );
  const named = (list: Named[]): [string, string][] => list.map((x) => [x.id, x.name]);

  return (
    <form onSubmit={save} style={{ background: 'white', padding: 18, borderRadius: 12 }}>
      <h3 style={{ marginTop: 0 }}>{call ? 'حجز موعد (الكول سنتر)' : 'زيارة العيادات الخارجية'}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, alignItems: 'end' }}>
        {select('patientId', 'المريض *', named(opt.patients))}
        {select('clinicId', 'العيادة *', named(opt.clinics))}
        {input('date', 'تاريخ الزيارة *', { type: 'date', required: true, min: today(), max: call ? undefined : today() })}
        {select('shift', 'الدوام *', shifts.map((s) => [s, s.replace('-', ' إلى ')]))}
        {input('referrer', 'اسم الطبيب المحول')}
        {select('doctorId', 'الطبيب *', doctors.map((d) => [d.doctorId, d.doctor]))}
        {select('visitTypeId', 'نوع الكشف *', named(types))}
        {call
          ? select('time', 'الوقت *', times.map((t) => [t, t]))
          : select('present', 'التوفر *', [['yes', 'المريض موجود بالعيادة'], ['no', 'المريض غير موجود بالعيادة']])}
        {select('insurerId', 'شركة التأمين *', [['none', 'بدون تأمين'], ...named(opt.insurers)])}
        {select('companyId', 'التعاقد *', named(opt.companies))}
        {canCopay && company && !company.isCash && input('copayPct', 'نسبة تحمّل المريض %', { type: 'number', min: 0, max: 100, step: '0.01', placeholder: 'حسب العقد' })}
        {input('employer', 'الشركة')}
        {!call && input('cardNo', 'رقم بطاقة التأمين')}
        {!call && input('cardExpiry', 'تاريخ انتهاء بطاقة التأمين', { type: 'date' })}
        <Field label="رسوم الزيارة (جنيه مصري)"><input value={price ? price.fee.toFixed(2) : ''} readOnly /></Field>
        <Field label="رسوم المريض (جنيه مصري)"><input value={price ? price.patientFee.toFixed(2) : ''} readOnly /></Field>
        <div style={{ gridColumn: '1 / -1' }}>{input('notes', 'الملاحظات')}</div>
      </div>
      {v.clinicId && v.date && shifts.length === 0 && <p>مفيش دكاترة في جدول العيادة دي في اليوم ده.</p>}
      {msg && <p style={{ color: msg.startsWith('تم') ? '#15803d' : '#b91c1c' }}>{msg}</p>}
      <button disabled={saving || price === null} style={{ marginTop: 12 }}>{call ? 'حجز' : 'تسجيل الزيارة'}</button>
      {canCopay && v.patientId && v.companyId && (
        <button type="button" disabled={saving} onClick={updateContract} style={{ marginTop: 12, marginInlineStart: 8 }}>تحديث التعاقد</button>
      )}
    </form>
  );
}
