import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Charge { id: string; description: string; qty: number; fullName: string; mrn: string; amount: string; cancelReason: string | null; cancelledBy: string | null; refundReceiptId: string | null }
interface Adm { id: string; fullName: string; mrn: string; admittedAt: string }
const errMsg = (e: unknown) => String((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'حصل خطأ');

export default function Cancellations() {
  const [data, setData] = useState<{ paid: Charge[]; cancelled: Charge[]; admissions: Adm[] }>({ paid: [], cancelled: [], admissions: [] });
  const [msg, setMsg] = useState('');
  const [q, setQ] = useState('');
  const load = () => { api.get('/cancellations').then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e))); };
  useEffect(load, []);

  async function run(url: string, body: object, done: string) {
    try {
      const r = (await api.post(url, body)).data;
      setMsg(r.number ? `${done}. إيصال ${r.number} بمبلغ ${r.amount}` : done);
      load();
    } catch (e) { setMsg(errMsg(e)); }
  }
  function withReason(url: string, question: string, done: string) {
    const reason = window.prompt(question)?.trim();
    if (reason) run(url, { reason }, done);
  }
  const match = (r: { fullName: string; mrn: string }) => `${r.fullName} ${r.mrn}`.includes(q.trim());

  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>الإلغاء والمستردات</h1><Link to="/">الرئيسية</Link></header>
      {msg && <p>{msg}</p>}
      <input placeholder="بحث باسم المريض أو رقمه" value={q} onChange={(e) => setQ(e.target.value)} />

      <h2>مستردات العيادات الخارجية</h2>
      <table style={{ width: '100%' }}>
        <thead><tr><th>المريض</th><th>الخدمة</th><th>الكمية</th><th>المبلغ</th><th></th></tr></thead>
        <tbody>{data.paid.filter(match).map((c) => (
          <tr key={c.id}><td>{c.fullName} ({c.mrn})</td><td>{c.description}</td><td>{c.qty}</td><td>{c.amount}</td>
            <td><button onClick={() => withReason(`/cancellations/charges/${c.id}/refund`, `رد ${c.amount} للمريض. اكتب السبب:`, 'تم الرد')}>رد</button></td></tr>
        ))}</tbody>
      </table>

      <h2>الخدمات الملغاة</h2>
      <table style={{ width: '100%' }}>
        <thead><tr><th>المريض</th><th>الخدمة</th><th>السبب</th><th>بواسطة</th><th></th></tr></thead>
        <tbody>{data.cancelled.filter(match).map((c) => (
          <tr key={c.id}><td>{c.fullName} ({c.mrn})</td><td>{c.description}</td><td>{c.cancelReason ?? '-'}</td><td>{c.cancelledBy ?? '-'}</td>
            <td>{!c.refundReceiptId && <button onClick={() => run(`/cancellations/charges/${c.id}/restore`, {}, 'تم الاسترجاع')}>استرجاع</button>}</td></tr>
        ))}</tbody>
      </table>

      <h2>إلغاء دخول / حجز عملية</h2>
      <table style={{ width: '100%' }}>
        <thead><tr><th>المريض</th><th>تاريخ الدخول</th><th></th></tr></thead>
        <tbody>{data.admissions.filter(match).map((a) => (
          <tr key={a.id}><td>{a.fullName} ({a.mrn})</td><td>{new Date(a.admittedAt).toLocaleString('ar-EG')}</td>
            <td><button onClick={() => withReason(`/cancellations/admissions/${a.id}/cancel`, 'هيتلغي الدخول والعمليات المجدولة. اكتب السبب:', 'تم إلغاء الدخول')}>إلغاء الدخول</button></td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
