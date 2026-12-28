import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { api } from '../api';

interface Named { id: string; name: string }
interface Slot { clinicId: string; doctorId: string; dayOfWeek: number; start: string; end: string; doctor: string; slotMinutes: number }
interface Options { patients: Named[]; clinics: Named[]; schedules: Slot[]; insurers: Named[]; companies: Named[]; types: string[]; visitClasses: (Named & { doctorId: string | null })[] }

export const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

const empty = () => ({
  patientId: '', clinicId: '', date: today(), shift: '', referrer: '', doctorId: '', visitClassId: '', visitType: '', time: '', present: '',
  insurerId: '', companyId: '', employer: '', cardNo: '', cardExpiry: '', fee: '0', patientPct: '100', notes: '',
});
type Values = ReturnType<typeof empty>;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label style={{ display: 'grid', gap: 4 }}>{label}{children}</label>;
}

export default function BookingForm({ mode, onSaved }: { mode: 'call' | 'clinic'; onSaved: () => void }) {
  const [opt, setOpt] = useState<Options>({ patients: [], clinics: [], schedules: [], insurers: [], companies: [], types: [], visitClasses: [] });
  const [fee, setFee] = useState<number | null>(null);
  const [v, setV] = useState<Values>(empty);
  const [taken, setTaken] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const call = mode === 'call';

  useEffect(() => { api.get('/booking/options').then((r) => setOpt(r.data)).catch((e) => setMsg(errMsg(e))); }, []);
  useEffect(() => {
    setTaken([]);
    if (call && v.doctorId && v.date) api.get('/booking/taken', { params: { doctorId: v.doctorId, date: v.date } }).then((r) => setTaken(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [call, v.doctorId, v.date]);

  useEffect(() => {
    setFee(null);
    if (!v.visitClassId || !v.companyId || !v.doctorId) return;
    let stale = false;
    api.get('/booking/price', { params: { visitClassId: v.visitClassId, companyId: v.companyId, doctorId: v.doctorId } })
      .then((r) => { if (!stale) { setFee(r.data.fee); setMsg(''); } })
      .catch((e) => { if (!stale) setMsg(errMsg(e)); });
    return () => { stale = true; };
  }, [v.visitClassId, v.companyId, v.doctorId]);

  const set = (k: keyof Values, value: string) => setV((old) => ({
    ...old,
    [k]: value,
    // تغيير العيادة أو التاريخ بيمسح اللي مبني عليهم
    ...(k === 'clinicId' || k === 'date' ? { shift: '', doctorId: '', visitClassId: '', time: '' } : {}),
    ...(k === 'shift' ? { doctorId: '', visitClassId: '', time: '' } : {}),
    ...(k === 'doctorId' ? { visitClassId: '', time: '' } : {}),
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
  // تصنيف الدكتور الخاص بياخد مكان العام اللي بنفس الاسم
  const own = opt.visitClasses.filter((c) => c.doctorId === v.doctorId);
  const classes = v.doctorId ? [...own, ...opt.visitClasses.filter((c) => !c.doctorId && !own.some((o) => o.name === c.name))] : [];
  const patientFee = ((fee ?? 0) * Number(v.patientPct)) / 100;

  async function save(e: FormEvent) {
    e.preventDefault();
    setMsg('');
    setSaving(true);
    const body: Record<string, unknown> = { ...v, patientPct: Number(v.patientPct) };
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
        {select('visitClassId', 'تصنيف الكشف *', named(classes))}
        {select('visitType', 'نوع الزيارة *', opt.types.map((t) => [t, t]))}
        {call
          ? select('time', 'الوقت *', times.map((t) => [t, t]))
          : select('present', 'التوفر *', [['yes', 'المريض موجود بالعيادة'], ['no', 'المريض غير موجود بالعيادة']])}
        {select('insurerId', 'شركة التأمين *', [['none', 'بدون تأمين'], ...named(opt.insurers)])}
        {select('companyId', 'التعاقد *', named(opt.companies))}
        {input('employer', 'الشركة')}
        {!call && input('cardNo', 'رقم بطاقة التأمين')}
        {!call && input('cardExpiry', 'تاريخ انتهاء بطاقة التأمين', { type: 'date' })}
        <Field label="رسوم الزيارة (جنيه مصري)"><input value={fee === null ? '' : fee.toFixed(2)} readOnly /></Field>
        {input('patientPct', 'حصة المريض (%)', { type: 'number', min: 0, max: 100, step: '0.01', required: true })}
        <Field label="رسوم المريض (جنيه مصري)"><input value={patientFee.toFixed(2)} readOnly /></Field>
        <div style={{ gridColumn: '1 / -1' }}>{input('notes', 'الملاحظات')}</div>
      </div>
      {v.clinicId && v.date && shifts.length === 0 && <p>مفيش دكاترة في جدول العيادة دي في اليوم ده.</p>}
      {msg && <p style={{ color: msg.startsWith('تم') ? '#15803d' : '#b91c1c' }}>{msg}</p>}
      <button disabled={saving || fee === null} style={{ marginTop: 12 }}>{call ? 'حجز' : 'تسجيل الزيارة'}</button>
    </form>
  );
}
