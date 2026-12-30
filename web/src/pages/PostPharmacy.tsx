import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

type Row = { day: string; drugs: string; supplies: string };
const errMsg = (e: unknown) => String((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'حصل خطأ');

export default function PostPharmacy() {
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => api.get('/finance/post-pharmacy').then((r) => setRows(r.data)).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, []);
  const post = (day: string) => {
    setBusy(true);
    api.post('/finance/post-pharmacy', { day })
      .then(() => { setMsg('تم الترحيل'); return load(); })
      .catch((e) => setMsg(errMsg(e)))
      .finally(() => setBusy(false));
  };
  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>ترحيل قيود الصيدلية</h1><nav><Link to="/">الرئيسية</Link></nav></header>
      {msg && <p>{msg}</p>}
      <table>
        <thead><tr><th>اليوم</th><th>تكلفة الأدوية</th><th>تكلفة المستلزمات</th><th></th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.day}><td>{r.day}</td><td>{r.drugs}</td><td>{r.supplies}</td><td><button disabled={busy} onClick={() => post(r.day)}>ترحيل</button></td></tr>
        ))}</tbody>
      </table>
      {!rows.length && <p>مفيش أيام مستنية الترحيل</p>}
    </div>
  );
}
