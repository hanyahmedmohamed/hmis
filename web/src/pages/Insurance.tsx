import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Insurer { id: string; name: string; coverage: number }
interface Patient { id: string; mrn: string; fullName: string }

export default function Insurance() {
  const { user } = useAuth();
  const [insurers, setInsurers] = useState<Insurer[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [name, setName] = useState('');
  const [coverage, setCoverage] = useState('80');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  async function load() {
    const [i, p, l] = await Promise.all([
      api.get('/insurers'), api.get('/patients', { params: { search } }), api.get('/insurers/patients'),
    ]);
    setInsurers(i.data);
    setPatients(p.data);
    setLinks(Object.fromEntries(l.data.map((x: { patientId: string; insurerId: string }) => [x.patientId, x.insurerId])));
  }

  async function act(fn: () => Promise<unknown>) {
    setError('');
    try {
      await fn();
      await load();
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      setError(Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ'));
    }
  }

  useEffect(() => { act(async () => undefined); }, [search]);

  const box = { background: 'white', padding: 20, borderRadius: 12 };

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a', padding: 24, display: 'grid', gap: 20, alignContent: 'start' }}>
      <div><Link to="/">الرئيسية</Link> | <Link to="/claims">مطالبات التأمين</Link></div>
      {error && <p style={{ color: '#dc2626' }}>{error}</p>}
      <section style={box}>
        <h3>شركات التأمين</h3>
        {insurers.map((i) => <p key={i.id}>{i.name} ({i.coverage}%)</p>)}
        {user?.role === 'admin' && (
          <>
            <input placeholder="اسم الشركة" value={name} onChange={(e) => setName(e.target.value)} />
            <input type="number" min={0} max={100} value={coverage} onChange={(e) => setCoverage(e.target.value)} /> %
            <button onClick={() => act(async () => { await api.post('/insurers', { name, coverage: Number(coverage) }); setName(''); })}>إضافة</button>
          </>
        )}
      </section>
      <section style={box}>
        <h3>تأمين المرضى</h3>
        <input placeholder="ابحث عن مريض" value={search} onChange={(e) => setSearch(e.target.value)} />
        {patients.map((p) => (
          <p key={p.id}>
            {p.mrn} - {p.fullName}{' '}
            <select value={links[p.id] ?? ''} onChange={(e) => act(() => api.put(`/insurers/patient/${p.id}`, { insurerId: e.target.value || null }))}>
              <option value="">بدون تأمين</option>
              {insurers.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </p>
        ))}
      </section>
    </div>
  );
}

