import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Row { id: string; fullName: string; mrn: string; dischargeOrder: { by: string; notes: string } | null; clearances: Record<string, { by: string }> | null }
const errMsg = (e: unknown) => String((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'حصل خطأ');

export default function Discharge() {
  const { user, can, hasRole } = useAuth();
  const [data, setData] = useState<{ rows: Row[]; departments: Record<string, string> }>({ rows: [], departments: {} });
  const [msg, setMsg] = useState('');
  const load = () => { api.get('/discharge').then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e))); };
  useEffect(load, []);

  const admin = user?.role === 'admin';
  const doctor = admin || hasRole('doctor');

  async function run(url: string, body: object = {}) {
    try { await api.post(url, body); setMsg('تم'); load(); } catch (e) { setMsg(errMsg(e)); }
  }
  function order(id: string) {
    const notes = window.prompt('ملاحظات أمر الخروج (اختياري):');
    if (notes !== null) run(`/discharge/${id}/order`, { notes });
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>أمر الخروج واعتمادات الإدارات</h1><Link to="/">الرئيسية</Link></header>
      {msg && <p>{msg}</p>}
      <table style={{ width: '100%' }}>
        <thead><tr><th>المريض</th><th>أمر الطبيب</th>{Object.values(data.departments).map((n) => <th key={n}>{n}</th>)}</tr></thead>
        <tbody>{data.rows.map((r) => (
          <tr key={r.id}>
            <td>{r.fullName} ({r.mrn})</td>
            <td>{r.dischargeOrder
              ? <>{r.dischargeOrder.by} {r.dischargeOrder.notes} {doctor && <button onClick={() => window.confirm('إلغاء أمر الخروج ومسح الاعتمادات؟') && run(`/discharge/${r.id}/order/cancel`)}>إلغاء</button>}</>
              : doctor && <button onClick={() => order(r.id)}>أمر خروج</button>}</td>
            {Object.keys(data.departments).map((d) => (
              <td key={d}>{r.clearances?.[d] ? `✓ ${r.clearances[d].by}`
                : r.dischargeOrder && can(`screen.clear-${d}`) ? <button onClick={() => run(`/discharge/${r.id}/clear/${d}`)}>اعتماد</button> : '-'}</td>
            ))}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
