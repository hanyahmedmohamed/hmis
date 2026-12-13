import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Log {
  id: string;
  userEmail: string | null;
  role: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  statusCode: number;
  ip: string | null;
  createdAt: string;
}

const input = { padding: 8, boxSizing: 'border-box' as const };

export default function Audit() {
  const [logs, setLogs] = useState<Log[]>([]);
  const [entity, setEntity] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      const res = await api.get('/audit', {
        params: { entity: entity || undefined, userEmail: userEmail || undefined },
      });
      setLogs(res.data);
      setError('');
    } catch {
      setError('تعذّر تحميل السجل (للأدمن فقط)');
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity, userEmail]);

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>سجل العمليات (Audit)</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24 }}>
        <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <select style={input} value={entity} onChange={(e) => setEntity(e.target.value)}>
              <option value="">كل الأقسام</option>
              <option value="patients">المرضى</option>
              <option value="doctors">الأطباء</option>
              <option value="appointments">المواعيد</option>
              <option value="invoices">الفواتير</option>
              <option value="admissions">الدخول</option>
              <option value="auth">الدخول للنظام</option>
            </select>
            <input
              style={{ ...input, flex: 1 }}
              placeholder="بحث بإيميل المستخدم"
              value={userEmail}
              onChange={(e) => setUserEmail(e.target.value)}
            />
          </div>
          {error && <p style={{ color: '#dc2626' }}>{error}</p>}
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'right', borderBottom: '2px solid #e2e8f0' }}>
                <th>الوقت</th>
                <th>المستخدم</th>
                <th>العملية</th>
                <th>القسم</th>
                <th>رقم السجل</th>
                <th>النتيجة</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td>{new Date(l.createdAt).toLocaleString('ar-EG')}</td>
                  <td>{l.userEmail ?? '-'}</td>
                  <td>{l.action}</td>
                  <td>{l.entity}</td>
                  <td style={{ fontSize: 12 }}>{l.entityId?.slice(0, 8) ?? '-'}</td>
                  <td style={{ color: l.statusCode >= 400 ? '#dc2626' : '#16a34a' }}>{l.statusCode}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {logs.length === 0 && !error && <p>لا توجد سجلات</p>}
        </section>
      </main>
    </div>
  );
}