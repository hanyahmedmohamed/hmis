import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

type Row = { month: string; budget: string; patients: string; insurers: string; other: string };

export default function BudgetCollection() {
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    setRows([]); setMsg('');
    if (year.length !== 4) return;
    api.get('/finance/budget-collection', { params: { year } }).then((r) => setRows(r.data)).catch(() => setMsg('حصل خطأ'));
  }, [year]);
  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>الميزانية والتحصيل</h1><nav><Link to="/">الرئيسية</Link></nav></header>
      {msg && <p>{msg}</p>}
      <p>السنة: <input type="number" value={year} onChange={(e) => setYear(e.target.value)} /></p>
      <table>
        <thead><tr><th>الشهر</th><th>الميزانية</th><th>تحصيل المرضى</th><th>تحصيل التأمين</th><th>مقبوضات أخرى</th><th>إجمالي التحصيل</th><th>الفرق</th><th>نسبة التحقيق</th></tr></thead>
        <tbody>{rows.map((r) => {
          const total = Number(r.patients) + Number(r.insurers) + Number(r.other);
          const budget = Number(r.budget);
          return (
            <tr key={r.month}><td>{r.month}</td><td>{budget.toFixed(2)}</td><td>{r.patients}</td><td>{r.insurers}</td><td>{r.other}</td>
              <td>{total.toFixed(2)}</td><td>{(total - budget).toFixed(2)}</td><td>{budget ? (total / budget * 100).toFixed(1) + '%' : '-'}</td></tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}
