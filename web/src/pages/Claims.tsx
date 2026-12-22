import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Claim {
  id: string; number: string; insurerName: string; insurerShare: string;
  fullName: string; collectedAt: string | null;
}

export default function Claims() {
  const { user } = useAuth();
  const [claims, setClaims] = useState<Claim[]>([]);
  const [error, setError] = useState('');

  const load = () =>
    api.get('/claims').then((r) => setClaims(r.data)).catch(() => setError('تعذّر تحميل المطالبات'));

  useEffect(() => { load(); }, []);

  const toggle = (id: string) =>
    api.patch(`/claims/${id}`).then(load).catch(() => setError('تعذّر الحفظ'));

  const due: Record<string, number> = {};
  claims.filter((c) => !c.collectedAt).forEach((c) => {
    due[c.insurerName] = (due[c.insurerName] ?? 0) + Number(c.insurerShare);
  });

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>مطالبات التأمين</h1>
        <Link to="/insurance">التأمين</Link>
      </header>
      {error && <p style={{ color: '#dc2626' }}>{error}</p>}
      {Object.entries(due).map(([name, total]) => <p key={name}><strong>{name}: {total.toFixed(2)} لسه ما اتحصّلش</strong></p>)}
      <table style={{ width: '100%', textAlign: 'right' }}>
        <thead><tr><th>الفاتورة</th><th>المريض</th><th>الشركة</th><th>المبلغ</th><th>تاريخ التحصيل</th><th></th></tr></thead>
        <tbody>
          {claims.map((c) => (
            <tr key={c.id}>
              <td>{c.number}</td><td>{c.fullName}</td><td>{c.insurerName}</td><td>{c.insurerShare}</td>
              <td>{c.collectedAt ?? '—'}</td>
              <td>{user?.role === 'admin' && <button onClick={() => toggle(c.id)}>{c.collectedAt ? 'إلغاء التحصيل' : 'تم التحصيل'}</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
