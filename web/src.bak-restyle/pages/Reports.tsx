import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Summary {
  patients: { total: number; recent: number };
  appointments: { today: number; upcoming: number };
  beds: { total: number; occupied: number; occupancyPct: number };
  revenue: { total: number; paid: number; outstanding: number; insurerDue: number };
  pharmacy: { lowStock: number; expiringBatches: number };
  bloodUnitsAvailable: number;
  pending: { lab: number; radiology: number; prescriptions: number };
  monthlyRevenue: { month: string; total: number; paid: number }[];
}

const money = (n: number) => n.toLocaleString('ar-EG', { minimumFractionDigits: 2 });

function Card({ title, value, sub, warn }: { title: string; value: string | number; sub?: string; warn?: boolean }) {
  return (
    <div style={{ background: 'white', padding: 20, borderRadius: 12 }}>
      <div style={{ color: '#64748b', fontSize: 14 }}>{title}</div>
      <div style={{ fontSize: 28, fontWeight: 700, color: warn ? '#dc2626' : '#0f172a' }}>{value}</div>
      {sub && <div style={{ color: '#64748b', fontSize: 13 }}>{sub}</div>}
    </div>
  );
}

export default function Reports() {
  const [s, setS] = useState<Summary | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/reports/summary')
      .then((r) => setS(r.data))
      .catch(() => setError('تعذّر تحميل التقارير (للأدمن فقط)'));
  }, []);

  const maxMonth = Math.max(1, ...(s?.monthlyRevenue.map((m) => m.total) ?? [1]));

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>التقارير</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24 }}>
        {error && <p style={{ color: '#dc2626' }}>{error}</p>}
        {s && (
          <>
            <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
              <Card title="المرضى" value={s.patients.total} sub={`${s.patients.recent} جديد آخر 30 يوم`} />
              <Card title="مواعيد اليوم" value={s.appointments.today} sub={`${s.appointments.upcoming} قادمة`} />
              <Card title="إشغال الأسرّة" value={`${s.beds.occupancyPct}%`} sub={`${s.beds.occupied} من ${s.beds.total}`} />
              <Card title="الإيرادات المحصّلة" value={money(s.revenue.paid)} sub={`من ${money(s.revenue.total)}`} />
              <Card title="المتبقي على المرضى" value={money(s.revenue.outstanding)} warn={s.revenue.outstanding > 0} />
              <Card title="المتبقي على التأمين" value={money(s.revenue.insurerDue)} warn={s.revenue.insurerDue > 0} />
              <Card title="أدوية ناقصة" value={s.pharmacy.lowStock} warn={s.pharmacy.lowStock > 0} />
              <Card title="دفعات تنتهي خلال 90 يوم" value={s.pharmacy.expiringBatches} warn={s.pharmacy.expiringBatches > 0} />
              <Card title="وحدات دم متاحة" value={s.bloodUnitsAvailable} />
              <Card title="تحاليل منتظرة" value={s.pending.lab} />
              <Card title="أشعة منتظرة" value={s.pending.radiology} />
              <Card title="روشتات منتظرة" value={s.pending.prescriptions} />
            </div>

            <section style={{ background: 'white', padding: 20, borderRadius: 12, marginTop: 24 }}>
              <h3 style={{ marginTop: 0 }}>الإيرادات الشهرية (آخر 6 شهور)</h3>
              {s.monthlyRevenue.length === 0 && <p>لا توجد بيانات</p>}
              {s.monthlyRevenue.map((m) => (
                <div key={m.month} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <span style={{ width: 70 }}>{m.month}</span>
                  <div style={{ flex: 1, background: '#e2e8f0', borderRadius: 4, height: 18, position: 'relative' }}>
                    <div style={{ width: `${(m.total / maxMonth) * 100}%`, background: '#93c5fd', height: '100%', borderRadius: 4 }} />
                    <div style={{ width: `${(m.paid / maxMonth) * 100}%`, background: '#2563eb', height: '100%', borderRadius: 4, position: 'absolute', top: 0, insetInlineStart: 0 }} />
                  </div>
                  <span style={{ width: 120, textAlign: 'end' }}>{money(m.paid)} / {money(m.total)}</span>
                </div>
              ))}
              <small style={{ color: '#64748b' }}>الأزرق الغامق = المحصّل، الفاتح = الإجمالي</small>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
