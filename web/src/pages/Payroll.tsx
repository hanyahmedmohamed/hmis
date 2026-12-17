import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Row {
  employeeId: string; code: string; fullName: string;
  base: number; absence: number; lateness: number; overtime: number; net: number;
}

export default function Payroll() {
  const [month, setMonth] = useState(() =>
    new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }).slice(0, 7));
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      setRows((await api.get('/payroll', { params: { month } })).data);
    } catch (err) {
      const x = err as { message: string; response?: { status: number; data?: { message?: string } } };
      setRows([]);
      setError('تعذّر تحميل المرتبات: ' + (x.response?.status ?? '') + ' ' + (x.response?.data?.message ?? x.message));
    }
  }

  useEffect(() => { if (month) load(); }, [month]);

  async function save(r: Row, value: string) {
    const baseSalary = Number(value);
    if (baseSalary === r.base) return;
    try {
      await api.patch(`/payroll/${r.employeeId}/salary`, { baseSalary });
      await load();
    } catch {
      setError('تعذّر حفظ المرتب، اكتب رقم صحيح');
    }
  }

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>المرتبات</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>
      <main style={{ padding: 24 }}>
        <section style={{ background: 'white', padding: 20, borderRadius: 12, overflowX: 'auto' }}>
          <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          {error && <p style={{ color: '#dc2626' }}>{error}</p>}
          <table style={{ width: '100%', textAlign: 'right', marginTop: 16 }}>
            <thead>
              <tr><th>الكود</th><th>الموظف</th><th>الأساسي</th><th>خصم الغياب</th><th>خصم التأخير</th><th>الإضافي</th><th>الصافي</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.employeeId}>
                  <td>{r.code}</td>
                  <td>{r.fullName}</td>
                  <td>
                    <input type="number" min={0} key={`${r.employeeId}-${r.base}`} defaultValue={r.base}
                      style={{ width: 100 }} onBlur={(e) => save(r, e.target.value)} />
                  </td>
                  <td>{r.absence}</td>
                  <td>{r.lateness}</td>
                  <td>{r.overtime}</td>
                  <td><strong>{r.net}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>
    </div>
  );
}

