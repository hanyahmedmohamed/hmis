import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

type Row = { id: string; type: string; date: string; title: string; party: string | null; ref: string | null; amount: string };
const errMsg = (e: unknown) => String((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'حصل خطأ');

export default function PostTreasury() {
  const [rows, setRows] = useState<Row[]>([]);
  const [accounts, setAccounts] = useState<{ name: string }[]>([]);
  const [cash, setCash] = useState('');
  const [pick, setPick] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api.get('/finance/post-treasury')
    .then((r) => { setRows(r.data.rows); setAccounts(r.data.accounts); })
    .catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, []);

  const post = (id: string) => {
    setBusy(true);
    api.post('/finance/post-treasury', { id, cashAccount: cash, account: pick[id] })
      .then(() => { setMsg('تم الترحيل'); return load(); })
      .catch((e) => setMsg(errMsg(e)))
      .finally(() => setBusy(false));
  };
  const select = (value: string, onChange: (v: string) => void, empty: string) => (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty}</option>
      {accounts.map((a) => <option key={a.name} value={a.name}>{a.name}</option>)}
    </select>
  );

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>ترحيل قيود الخزينة</h1>
        <nav><Link to="/">الرئيسية</Link></nav>
      </header>
      {msg && <p>{msg}</p>}
      <p>حساب الخزينة / البنك: {select(cash, setCash, 'اختار الحساب')}</p>
      <table>
        <thead><tr><th>التاريخ</th><th>النوع</th><th>الجهة</th><th>البيان</th><th>المرجع</th><th>المبلغ</th><th>الحساب المقابل</th><th></th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}>
            <td>{r.date}</td><td>{r.type === 'receipts' ? 'مقبوضات' : 'مدفوعات'}</td><td>{r.party}</td><td>{r.title}</td><td>{r.ref}</td><td>{r.amount}</td>
            <td>{select(pick[r.id] ?? '', (v) => setPick({ ...pick, [r.id]: v }), 'اختار الحساب')}</td>
            <td><button disabled={busy || !cash || !pick[r.id]} onClick={() => post(r.id)}>ترحيل</button></td>
          </tr>
        ))}</tbody>
      </table>
      {!rows.length && <p>مفيش حركات معتمدة مستنية الترحيل</p>}
    </div>
  );
}
