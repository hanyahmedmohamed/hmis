import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Patient {
  id: string;
  mrn: string;
  fullName: string;
}

interface Bed {
  id: string;
  number: string;
  type: 'general' | 'semi_deluxe' | 'deluxe';
  status: 'available' | 'occupied' | 'maintenance';
  ward: { id: string; name: string };
}

interface Admission {
  id: string;
  admittedAt: string;
  dailyRate: string;
  reason: string | null;
  patient: Patient;
  bed: Bed;
}

const typeNames = { general: 'عادي', semi_deluxe: 'نص فاخر', deluxe: 'فاخر' };
const statusNames = { available: 'متاح', occupied: 'مشغول', maintenance: 'صيانة' };
const statusColors = { available: '#16a34a', occupied: '#dc2626', maintenance: '#64748b' };
const input = { padding: 8, width: '100%', boxSizing: 'border-box' as const };

function errorText(err: unknown) {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
}

export default function Wards() {
  const [beds, setBeds] = useState<Bed[]>([]);
  const [admissions, setAdmissions] = useState<Admission[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [patientId, setPatientId] = useState('');
  const [bedId, setBedId] = useState('');
  const [reason, setReason] = useState('');
  const [transferTo, setTransferTo] = useState<Record<string, string>>({});

  async function load() {
    try {
      const [b, a, p] = await Promise.all([
        api.get('/beds'),
        api.get('/admissions', { params: { open: true } }),
        api.get('/patients'),
      ]);
      setBeds(b.data);
      setAdmissions(a.data);
      setPatients(p.data);
    } catch {
      setError('تعذّر تحميل البيانات');
    }
  }

  useEffect(() => {
    load();
  }, []);

  const freeBeds = beds.filter((b) => b.status === 'available');

  async function handleAdmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await api.post('/admissions', { patientId, bedId, reason: reason || undefined });
      setMsg('تم دخول المريض');
      setPatientId('');
      setBedId('');
      setReason('');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function handleTransfer(id: string) {
    setError('');
    setMsg('');
    try {
      await api.post(`/admissions/${id}/transfer`, { bedId: transferTo[id] });
      setMsg('تم التحويل');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function handleDischarge(id: string) {
    if (!confirm('تأكيد خروج المريض وإنشاء فاتورة الإقامة؟')) return;
    setError('');
    setMsg('');
    try {
      const res = await api.post(`/admissions/${id}/discharge`, {});
      setMsg(`تم الخروج. الفاتورة ${res.data.invoice.number} بإجمالي ${res.data.invoice.total}`);
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>الأسرّة والدخول</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24, gridTemplateColumns: '1fr 2fr' }}>
        <div style={{ display: 'grid', gap: 24, alignSelf: 'start' }}>
          <form onSubmit={handleAdmit} style={{ background: 'white', padding: 20, borderRadius: 12 }}>
            <h3 style={{ marginTop: 0 }}>دخول مريض</h3>
            <label>المريض</label>
            <select style={input} value={patientId} onChange={(e) => setPatientId(e.target.value)} required>
              <option value="">اختر مريض</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.mrn} - {p.fullName}</option>
              ))}
            </select>
            <label>السرير</label>
            <select style={input} value={bedId} onChange={(e) => setBedId(e.target.value)} required>
              <option value="">اختر سرير متاح</option>
              {freeBeds.map((b) => (
                <option key={b.id} value={b.id}>{b.ward.name} - {b.number} ({typeNames[b.type]})</option>
              ))}
            </select>
            <label>سبب الدخول (اختياري)</label>
            <input style={input} value={reason} onChange={(e) => setReason(e.target.value)} />
            {error && <p style={{ color: '#dc2626' }}>{error}</p>}
            {msg && <p style={{ color: '#16a34a' }}>{msg}</p>}
            <button type="submit" style={{ marginTop: 12, width: '100%', padding: 10, background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
              دخول
            </button>
          </form>

          <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
            <h3 style={{ marginTop: 0 }}>الأسرّة</h3>
            {beds.map((b) => (
              <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid #e2e8f0' }}>
                <span>{b.ward.name} - {b.number} ({typeNames[b.type]})</span>
                <span style={{ color: statusColors[b.status] }}>{statusNames[b.status]}</span>
              </div>
            ))}
            {beds.length === 0 && <p>لا توجد أسرّة</p>}
          </section>
        </div>

        <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
          <h3 style={{ marginTop: 0 }}>المرضى المقيمين حالياً</h3>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'right', borderBottom: '2px solid #e2e8f0' }}>
                <th>المريض</th>
                <th>السرير</th>
                <th>منذ</th>
                <th>تحويل</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {admissions.map((a) => (
                <tr key={a.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td>{a.patient.fullName}</td>
                  <td>{a.bed.number} ({typeNames[a.bed.type]})</td>
                  <td>{new Date(a.admittedAt).toLocaleDateString('ar-EG')}</td>
                  <td>
                    <span style={{ display: 'flex', gap: 4 }}>
                      <select value={transferTo[a.id] ?? ''} onChange={(e) => setTransferTo({ ...transferTo, [a.id]: e.target.value })}>
                        <option value="">سرير...</option>
                        {freeBeds.map((b) => (
                          <option key={b.id} value={b.id}>{b.number} ({typeNames[b.type]})</option>
                        ))}
                      </select>
                      <button onClick={() => handleTransfer(a.id)} disabled={!transferTo[a.id]}>نقل</button>
                    </span>
                  </td>
                  <td>
                    <button onClick={() => handleDischarge(a.id)} style={{ color: '#dc2626', background: 'none', border: '1px solid #dc2626', borderRadius: 6, cursor: 'pointer' }}>
                      خروج
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {admissions.length === 0 && <p>لا يوجد مرضى مقيمين</p>}
        </section>
      </main>
    </div>
  );
}