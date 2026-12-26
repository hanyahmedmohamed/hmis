import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

type Row = Record<string, string | number | null>;
interface Data { rows: Row[]; patients?: Row[]; doctors?: Row[] }
type Act = (url: string, body?: object) => void;
const errMsg = (e: unknown) => String((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'حصل خطأ');

function Page({ title, path, head, row, form }: { title: string; path: string; head: string[]; row: (r: Row, act: Act, d: Data) => ReactNode[]; form?: (d: Data) => ReactNode }) {
  const [data, setData] = useState<Data>({ rows: [] });
  const [msg, setMsg] = useState('');
  const load = () => { api.get(`/desk/${path}`).then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e))); };
  useEffect(load, [path]);
  const act: Act = (url, body = {}) => { api.post(`/desk/${url}`, body).then(() => { setMsg('تم'); load(); }).catch((e) => setMsg(errMsg(e))); };
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget;
    api.post(`/desk/${path}`, Object.fromEntries(new FormData(f))).then(() => { f.reset(); setMsg('تم'); load(); }).catch((x) => setMsg(errMsg(x)));
  }
  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>{title}</h1><Link to="/">الرئيسية</Link></header>
      {msg && <p>{msg}</p>}
      {form && <form onSubmit={submit}>{form(data)} <button type="submit">إضافة</button></form>}
      <table style={{ width: '100%' }}>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{data.rows.map((r) => <tr key={String(r.id)}>{row(r, act, data).map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

const pick = (name: string, label: string, list: Row[] = []) => (
  <select name={name} required defaultValue=""><option value="" disabled>{label}</option>{list.map((o) => <option key={String(o.id)} value={String(o.id)}>{o.name}</option>)}</select>
);
const when = (v: unknown) => new Date(String(v)).toLocaleString('ar-EG');

export const VisitDesk = () => (
  <Page title="الزيارات غير المغلقة" path="visits" head={['المريض', 'التاريخ', 'الشكوى', 'النوع', 'الطبيب', 'تحويل لطبيب']}
    row={(r, act, d) => [r.patient, when(r.createdAt), r.complaint,
      <select value={String(r.type)} onChange={(e) => act(`visits/${r.id}/type`, { type: e.target.value })}><option value="clinic">عيادة</option><option value="emergency">طوارئ</option></select>,
      r.doctor ?? '-',
      <select value="" onChange={(e) => act(`visits/${r.id}/doctor`, { doctorId: e.target.value })}><option value="" disabled>اختر</option>{d.doctors?.map((o) => <option key={String(o.id)} value={String(o.id)}>{o.name}</option>)}</select>]} />
);

export const Followups = () => (
  <Page title="تسجيل المتابعات" path="followups" head={['المريض', 'المتابعة', 'بواسطة', 'التاريخ']}
    form={(d) => <>{pick('patientId', 'المريض', d.patients)} <input name="note" placeholder="المتابعة" required minLength={3} /></>}
    row={(r) => [r.patient, r.note, r.createdBy, when(r.createdAt)]} />
);

export const DoctorLeaves = () => (
  <Page title="اعتذارات الأطباء" path="leaves" head={['الطبيب', 'من', 'إلى', 'السبب', 'مواعيد محجوزة متأثرة', '']}
    form={(d) => <>{pick('doctorId', 'الطبيب', d.doctors)} <input type="date" name="fromDate" required /> <input type="date" name="toDate" required /> <input name="reason" placeholder="السبب" required minLength={3} /></>}
    row={(r, act) => [r.doctor, r.fromDate, r.toDate, r.reason, r.booked, <button onClick={() => window.confirm('حذف الاعتذار؟') && act(`leaves/${r.id}/delete`)}>حذف</button>]} />
);

export const StayReservations = () => (
  <Page title="حجز إقامة رعاية" path="reservations" head={['المريض', 'التاريخ', 'ملاحظات', 'الحالة', '']}
    form={(d) => <>{pick('patientId', 'المريض', d.patients)} <input type="date" name="date" required /> <input name="note" placeholder="نوع الإقامة / ملاحظات" required minLength={3} /></>}
    row={(r, act) => [r.patient, r.date, r.note, r.status === 'booked' ? 'محجوز' : r.status === 'done' ? 'تم الدخول' : 'ملغي',
      r.status === 'booked' && <><button onClick={() => act(`reservations/${r.id}/done`)}>تم الدخول</button> <button onClick={() => window.confirm('إلغاء الحجز؟') && act(`reservations/${r.id}/cancel`)}>إلغاء</button></>]} />
);

export const Discounts = () => (
  <Page title="خصومات المرضى" path="discounts" head={['المريض', 'الخدمة', 'الكمية', 'السعر', 'الخصم %', '']}
    row={(r, act) => [r.patient, r.description, r.qty, r.unitPrice, r.discountPct,
      <button onClick={() => {
        const pct = window.prompt('نسبة الخصم % (صفر لإلغاء الخصم):'); if (!pct) return;
        const reason = window.prompt('سبب الخصم:'); if (reason) act(`discounts/${r.id}`, { pct: Number(pct), reason });
      }}>خصم</button>]} />
);

export const Approvals = () => (
  <Page title="الموافقة على الخدمات" path="approvals" head={['المريض', 'الخدمة', 'الكمية', 'الحالة', 'رقم الموافقة', '']}
    row={(r, act) => {
      const send = (status: string) => { const number = window.prompt('رقم خطاب الموافقة / الرفض:'); if (number) act(`approvals/${r.id}`, { status, number }); };
      return [r.patient, r.description, r.qty, r.approvalStatus === 'approved' ? 'موافق' : r.approvalStatus === 'rejected' ? 'مرفوض' : 'منتظر', r.approvalNo ?? '-',
        <><button onClick={() => send('approved')}>موافقة</button> <button onClick={() => send('rejected')}>رفض</button></>];
    }} />
);
