import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Data {
  totals: { patients: string; insurers: string; suppliers: string; expenses: string };
  list: { id: string; date: string; category: string; amount: string; note: string | null }[];
}
const categories = ['مرتبات', 'إيجار', 'كهرباء ومياه', 'صيانة', 'مشتريات نقدية', 'أخرى'];

export default function Accounts() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const [month, setMonth] = useState(today.slice(0, 7));
  const [data, setData] = useState<Data | null>(null);
  const [msg, setMsg] = useState('');

  const load = () => api.get('/accounts', { params: { month } })
    .then((r) => setData(r.data)).catch(() => { setData(null); setMsg('تعذّر التحميل'); });
  useEffect(() => { if (month) load(); }, [month]);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    try {
      await api.post('/accounts/expenses', {
        date: f.get('date'), category: f.get('category'),
        amount: Number(f.get('amount')), note: String(f.get('note')) || undefined,
      });
      form.reset();
      setMsg('تم الحفظ');
      load();
    } catch {
      setMsg('تعذّر الحفظ');
    }
  }

  const t = data?.totals;
  const income = Number(t?.patients ?? 0) + Number(t?.insurers ?? 0);
  const out = Number(t?.suppliers ?? 0) + Number(t?.expenses ?? 0);

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>الحسابات</h1>
        <Link to="/">الرئيسية</Link>
      </header>
      <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      <p>{msg}</p>
      <p>تحصيل من المرضى: {Number(t?.patients ?? 0).toFixed(2)}</p>
      <p>تحصيل من التأمين: {Number(t?.insurers ?? 0).toFixed(2)}</p>
      <p>سداد موردين: {Number(t?.suppliers ?? 0).toFixed(2)}</p>
      <p>مصروفات أخرى: {Number(t?.expenses ?? 0).toFixed(2)}</p>
      <h3>الصافي: {(income - out).toFixed(2)}</h3>

      <form onSubmit={add}>
        <input name="date" type="date" defaultValue={today} required />
        <select name="category">{categories.map((c) => <option key={c}>{c}</option>)}</select>
        <input name="amount" type="number" min={0.01} step="0.01" placeholder="المبلغ" required />
        <input name="note" placeholder="ملاحظة" />
        <button>إضافة مصروف</button>
      </form>

      <table style={{ width: '100%', textAlign: 'right' }}>
        <thead><tr><th>التاريخ</th><th>البند</th><th>المبلغ</th><th>ملاحظة</th></tr></thead>
        <tbody>
          {data?.list.map((x) => <tr key={x.id}><td>{x.date}</td><td>{x.category}</td><td>{x.amount}</td><td>{x.note}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}
