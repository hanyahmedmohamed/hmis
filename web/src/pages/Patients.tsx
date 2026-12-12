import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Patient {
  id: string;
  mrn: string;
  fullName: string;
  nationalId: string | null;
  dob: string;
  gender: string;
  phone: string | null;
}

const input = { padding: 8, width: '100%', boxSizing: 'border-box' as const };

export default function Patients() {
  const { user } = useAuth();
  const canCreate = user?.role === 'admin' || user?.role === 'receptionist';

  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [fullName, setFullName] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState('M');
  const [phone, setPhone] = useState('');

  async function load(q = '') {
    try {
      const res = await api.get('/patients', { params: { search: q } });
      setPatients(res.data);
    } catch {
      setError('تعذّر تحميل المرضى');
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      const body: Record<string, string> = { fullName, dob, gender };
      if (nationalId) body.nationalId = nationalId;
      if (phone) body.phone = phone;
      const res = await api.post('/patients', body);
      setMsg(`تم التسجيل. رقم الملف: ${res.data.mrn}`);
      setFullName('');
      setNationalId('');
      setDob('');
      setPhone('');
      load(search);
    } catch (err: unknown) {
      const m = (err as { response?: { data?: { message?: string | string[] } } })
        .response?.data?.message;
      setError(Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ'));
    }
  }

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>المرضى</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24, gridTemplateColumns: canCreate ? '1fr 2fr' : '1fr' }}>
        {canCreate && (
          <form onSubmit={handleAdd} style={{ background: 'white', padding: 20, borderRadius: 12, alignSelf: 'start' }}>
            <h3 style={{ marginTop: 0 }}>تسجيل مريض جديد</h3>
            <label>الاسم الكامل</label>
            <input style={input} value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            <label>الرقم القومي (اختياري)</label>
            <input style={input} value={nationalId} onChange={(e) => setNationalId(e.target.value)} />
            <label>تاريخ الميلاد</label>
            <input style={input} type="date" value={dob} onChange={(e) => setDob(e.target.value)} required />
            <label>النوع</label>
            <select style={input} value={gender} onChange={(e) => setGender(e.target.value)}>
              <option value="M">ذكر</option>
              <option value="F">أنثى</option>
            </select>
            <label>الموبايل (اختياري)</label>
            <input style={input} value={phone} onChange={(e) => setPhone(e.target.value)} />
            {error && <p style={{ color: '#dc2626' }}>{error}</p>}
            {msg && <p style={{ color: '#16a34a' }}>{msg}</p>}
            <button type="submit" style={{ marginTop: 12, width: '100%', padding: 10, background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
              تسجيل
            </button>
          </form>
        )}

        <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
          <input
            style={{ ...input, marginBottom: 12 }}
            placeholder="ابحث بالاسم أو MRN أو الرقم القومي"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              load(e.target.value);
            }}
          />
          {!canCreate && error && <p style={{ color: '#dc2626' }}>{error}</p>}
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'right', borderBottom: '2px solid #e2e8f0' }}>
                <th>MRN</th>
                <th>الاسم</th>
                <th>الميلاد</th>
                <th>النوع</th>
                <th>الموبايل</th>
              </tr>
            </thead>
            <tbody>
              {patients.map((p) => (
                <tr key={p.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td>{p.mrn}</td>
                  <td>{p.fullName}</td>
                  <td>{p.dob}</td>
                  <td>{p.gender === 'M' ? 'ذكر' : 'أنثى'}</td>
                  <td>{p.phone}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {patients.length === 0 && <p>لا يوجد مرضى</p>}
        </section>
      </main>
    </div>
  );
}