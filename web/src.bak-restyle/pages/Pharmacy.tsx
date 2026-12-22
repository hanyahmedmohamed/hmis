import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Stock {
  id: string;
  name: string;
  unit: string;
  reorderLevel: number;
  stock: number;
  nearestExpiry: string | null;
}

interface Alerts {
  lowStock: Stock[];
  expiring: { drug: string; batchNumber: string; quantity: number; expiryDate: string; expired: boolean }[];
}

interface Rx {
  id: string;
  status: 'pending' | 'dispensed' | 'cancelled';
  createdAt: string;
  patient: { id: string; fullName: string; mrn: string };
  doctor: { id: string; user?: { fullName: string } };
  items: { id: string; quantity: number; instructions: string | null; drug: { name: string } }[];
}

interface Patient { id: string; mrn: string; fullName: string }
interface Doctor { id: string; user?: { fullName: string }; specialization: string }

const rxStatus = { pending: 'في الانتظار', dispensed: 'تم الصرف', cancelled: 'ملغية' };
const input = { padding: 8, width: '100%', boxSizing: 'border-box' as const };
const btn = { padding: 10, background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer', width: '100%', marginTop: 8 };

function errorText(err: unknown) {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
}

export default function Pharmacy() {
  const { user } = useAuth();
  const role = user?.role;
  const canStock = role === 'admin' || role === 'pharmacist';
  const canPrescribe = role === 'admin' || role === 'doctor';

  const [stock, setStock] = useState<Stock[]>([]);
  const [alerts, setAlerts] = useState<Alerts | null>(null);
  const [rxs, setRxs] = useState<Rx[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [drugName, setDrugName] = useState('');
  const [batchDrug, setBatchDrug] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [batchQty, setBatchQty] = useState(1);
  const [batchExp, setBatchExp] = useState('');

  const [rxPatient, setRxPatient] = useState('');
  const [rxDoctor, setRxDoctor] = useState('');
  const [rxDrug, setRxDrug] = useState('');
  const [rxQty, setRxQty] = useState(1);

   async function load() {
    const get = async <T,>(url: string, set: (d: T) => void) => {
      try {
        const res = await api.get(url);
        set(res.data as T);
      } catch {
        setError(`تعذّر تحميل ${url}`);
      }
    };
    setError('');
    await Promise.all([
      get<Stock[]>('/drugs/stock', setStock),
      get<Rx[]>('/prescriptions', setRxs),
      canStock ? get<Alerts>('/drugs/alerts', setAlerts) : Promise.resolve(),
      canPrescribe ? get<Patient[]>('/patients', setPatients) : Promise.resolve(),
      canPrescribe ? get<Doctor[]>('/doctors', setDoctors) : Promise.resolve(),
    ]);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setError('');
    setMsg('');
    try {
      await fn();
      setMsg(ok);
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  function addDrug(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      await api.post('/drugs', { name: drugName });
      setDrugName('');
    }, 'تم إضافة الدواء');
  }

  function addBatch(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      await api.post('/drug-batches', { drugId: batchDrug, batchNumber: batchNo, quantity: batchQty, expiryDate: batchExp });
      setBatchNo('');
    }, 'تم إضافة الدفعة');
  }

  function addRx(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      await api.post('/prescriptions', { patientId: rxPatient, doctorId: rxDoctor, items: [{ drugId: rxDrug, quantity: rxQty }] });
    }, 'تم تسجيل الروشتة');
  }

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>الصيدلية</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24, gridTemplateColumns: '1fr 2fr' }}>
        <div style={{ display: 'grid', gap: 24, alignSelf: 'start' }}>
          {canStock && (
            <>
              <form onSubmit={addDrug} style={{ background: 'white', padding: 20, borderRadius: 12 }}>
                <h3 style={{ marginTop: 0 }}>دواء جديد</h3>
                <input style={input} placeholder="اسم الدواء" value={drugName} onChange={(e) => setDrugName(e.target.value)} required minLength={2} />
                <button style={btn}>إضافة</button>
              </form>
              <form onSubmit={addBatch} style={{ background: 'white', padding: 20, borderRadius: 12 }}>
                <h3 style={{ marginTop: 0 }}>استلام دفعة</h3>
                <select style={input} value={batchDrug} onChange={(e) => setBatchDrug(e.target.value)} required>
                  <option value="">اختر دواء</option>
                  {stock.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <input style={{ ...input, marginTop: 6 }} placeholder="رقم الدفعة" value={batchNo} onChange={(e) => setBatchNo(e.target.value)} required />
                <input style={{ ...input, marginTop: 6 }} type="number" min={1} value={batchQty} onChange={(e) => setBatchQty(Number(e.target.value))} required />
                <label>تاريخ الصلاحية</label>
                <input style={input} type="date" value={batchExp} onChange={(e) => setBatchExp(e.target.value)} required />
                <button style={btn}>استلام</button>
              </form>
            </>
          )}
          {canPrescribe && (
            <form onSubmit={addRx} style={{ background: 'white', padding: 20, borderRadius: 12 }}>
              <h3 style={{ marginTop: 0 }}>روشتة جديدة</h3>
              <select style={input} value={rxPatient} onChange={(e) => setRxPatient(e.target.value)} required>
                <option value="">المريض</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.mrn} - {p.fullName}</option>)}
              </select>
              <select style={{ ...input, marginTop: 6 }} value={rxDoctor} onChange={(e) => setRxDoctor(e.target.value)} required>
                <option value="">الدكتور</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.user?.fullName} - {d.specialization}</option>)}
              </select>
              <select style={{ ...input, marginTop: 6 }} value={rxDrug} onChange={(e) => setRxDrug(e.target.value)} required>
                <option value="">الدواء</option>
                {stock.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <input style={{ ...input, marginTop: 6 }} type="number" min={1} value={rxQty} onChange={(e) => setRxQty(Number(e.target.value))} required />
              <button style={btn}>تسجيل الروشتة</button>
            </form>
          )}
          {error && <p style={{ color: '#dc2626' }}>{error}</p>}
          {msg && <p style={{ color: '#16a34a' }}>{msg}</p>}
        </div>

        <div style={{ display: 'grid', gap: 24, alignSelf: 'start' }}>
          {alerts && (alerts.lowStock.length > 0 || alerts.expiring.length > 0) && (
            <section style={{ background: '#fef2f2', padding: 20, borderRadius: 12, border: '1px solid #fecaca' }}>
              <h3 style={{ marginTop: 0, color: '#b91c1c' }}>تنبيهات</h3>
              {alerts.lowStock.map((s) => <div key={s.id}>⚠️ {s.name}: المخزون {s.stock} (حد الطلب {s.reorderLevel})</div>)}
              {alerts.expiring.map((b, i) => (
                <div key={i}>{b.expired ? '⛔ منتهية' : '⏳ قاربت على الانتهاء'}: {b.drug} - دفعة {b.batchNumber} ({b.quantity}) - {b.expiryDate.slice(0, 10)}</div>
              ))}
            </section>
          )}

          <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
            <h3 style={{ marginTop: 0 }}>المخزون الصالح</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ textAlign: 'right', borderBottom: '2px solid #e2e8f0' }}>
                  <th>الدواء</th><th>الكمية</th><th>أقرب صلاحية</th>
                </tr>
              </thead>
              <tbody>
                {stock.map((s) => (
                  <tr key={s.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td>{s.name}</td>
                    <td style={{ color: s.stock <= s.reorderLevel ? '#dc2626' : undefined }}>{s.stock} {s.unit}</td>
                    <td>{s.nearestExpiry ? new Date(s.nearestExpiry).toLocaleDateString('ar-EG') : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {stock.length === 0 && <p>لا توجد أدوية</p>}
          </section>

          <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
            <h3 style={{ marginTop: 0 }}>الروشتات</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ textAlign: 'right', borderBottom: '2px solid #e2e8f0' }}>
                  <th>المريض</th><th>الأدوية</th><th>الحالة</th><th></th>
                </tr>
              </thead>
              <tbody>
                {rxs.map((r) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td>{r.patient.fullName}</td>
                    <td>{r.items.map((i) => `${i.drug.name} × ${i.quantity}`).join('، ')}</td>
                    <td>{rxStatus[r.status]}</td>
                    <td>
                      {r.status === 'pending' && canStock && (
                        <button onClick={() => run(() => api.patch(`/prescriptions/${r.id}/dispense`), 'تم الصرف')}>صرف</button>
                      )}
                      {r.status === 'pending' && (
                        <button onClick={() => run(() => api.patch(`/prescriptions/${r.id}/cancel`), 'تم الإلغاء')} style={{ marginInlineStart: 4 }}>إلغاء</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rxs.length === 0 && <p>لا توجد روشتات</p>}
          </section>
        </div>
      </main>
    </div>
  );
}