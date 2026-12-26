import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from '../api';

interface Rule { id: string; category: string | null; serviceId: string | null; serviceName: string | null; type: string | null; value: string | null; maxCompany: string | null }
const box = { background: 'white', padding: 20, borderRadius: 12, marginBottom: 16 };
const row = { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } as const;

// قسم جوه شاشة الشركات: تحمّل المريض وحدود مدفوع الشركة
export default function CompanyCopay({ companyId }: { companyId: string }) {
  const [opt, setOpt] = useState({ companies: [] as { id: string; name: string }[], services: [] as { id: string; name: string; category: string }[], categories: [] as string[] });
  const [scope, setScope] = useState<'all' | 'category' | 'service'>('all');
  const [rules, setRules] = useState<Rule[]>([]);
  const [error, setError] = useState('');

  const errorText = (e: unknown) => {
    const m = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
    return Array.isArray(m) ? m.join('، ') : (m ?? 'حصل خطأ');
  };
  const load = () => api.get('/copay-rules', { params: { companyId } }).then((r) => setRules(r.data)).catch((e) => setError(errorText(e)));
  useEffect(() => {
    setError(''); setRules([]); setScope('all');
    api.get('/copay-rules/options').then((r) => setOpt(r.data)).catch((e) => setError(errorText(e)));
    load();
  }, [companyId]);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== '')) as Record<string, string>;
    setError('');
    try {
      await api.put('/copay-rules', {
        companyId, category: f.category, serviceId: f.serviceId, type: f.type,
        value: f.value === undefined ? undefined : Number(f.value),
        maxCompany: f.maxCompany === undefined ? undefined : Number(f.maxCompany),
      });
      form.reset();
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  const isCredit = opt.companies.some((c) => c.id === companyId);

  return (
    <section style={box}>
      <h3 style={{ marginTop: 0 }}>تحمّل المريض وحد أقصى مدفوع الشركة</h3>
      {error && <p style={{ color: '#dc2626' }}>{error}</p>}
      {opt.companies.length > 0 && !isCredit ? <p>الشركة دي نقدي: المريض بيدفع الحساب كله، فمفيش تحمّل.</p> : (
        <>
          <form onSubmit={save} style={row}>
            <select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
              <option value="all">العقد كله</option><option value="category">قسم</option><option value="service">خدمة / عملية</option>
            </select>
            {scope === 'category' && <select name="category" required><option value="">القسم...</option>{opt.categories.map((c) => <option key={c}>{c}</option>)}</select>}
            {scope === 'service' && <select name="serviceId" required><option value="">الخدمة...</option>{opt.services.map((s) => <option key={s.id} value={s.id}>{s.category} - {s.name}</option>)}</select>}
            <select name="type"><option value="">تحمّل: بدون تحديد</option><option value="pct">نسبة %</option><option value="amount">مبلغ لكل وحدة</option></select>
            <input name="value" type="number" min={0} step="0.01" placeholder="القيمة" style={{ width: 90 }} />
            {scope !== 'service' && <input name="maxCompany" type="number" min={0} step="0.01" placeholder="أقصى مدفوع للشركة" style={{ width: 150 }} />}
            <button>حفظ</button>
          </form>
          <table style={{ width: '100%', marginTop: 12, textAlign: 'right' }}>
            <thead><tr><th>على</th><th>تحمّل المريض</th><th>أقصى مدفوع للشركة في الزيارة/الدخول</th><th /></tr></thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id}>
                  <td>{r.serviceName ?? r.category ?? 'العقد كله'}</td>
                  <td>{r.type ? (r.type === 'pct' ? `${Number(r.value)}%` : `${r.value} للوحدة`) : '—'}</td>
                  <td>{r.maxCompany ?? '—'}</td>
                  <td><button onClick={() => api.delete(`/copay-rules/${r.id}`).then(() => load()).catch((e) => setError(errorText(e)))}>حذف</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
