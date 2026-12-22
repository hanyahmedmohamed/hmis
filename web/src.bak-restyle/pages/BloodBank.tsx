import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Unit { id: string; bagNumber: string; bloodType: string; expiryDate: string }
interface Req {
  id: string;
  status: 'pending' | 'reserved' | 'transfused' | 'cancelled';
  unitsRequested: number;
  patientBloodType: string;
  patient: { fullName: string; mrn: string };
  units: Unit[];
}
interface Inv { bloodType: string; count: number; nearestExpiry: string }
interface Patient { id: string; mrn: string; fullName: string; bloodType: string | null }
interface Doctor { id: string; user?: { fullName: string }; specialization: string }

const TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const statusNames = { pending: 'انتظار', reserved: 'محجوز', transfused: 'تم النقل', cancelled: 'ملغي' };
const input = { padding: 8, width: '100%', boxSizing: 'border-box' as const };
const btn = { padding: 10, background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer', width: '100%', marginTop: 8 };

function errorText(err: unknown) {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
}

export default function BloodBank() {
  const { user } = useAuth();
  const role = user?.role;
  const canStock = role === 'admin' || role === 'blood_bank';
  const canRequest = role === 'admin' || role === 'doctor';
  const canTransfuse = role === 'admin' || role === 'blood_bank' || role === 'nurse';

  const [inv, setInv] = useState<Inv[]>([]);
  const [reqs, setReqs] = useState<Req[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [bag, setBag] = useState('');
  const [bType, setBType] = useState('A+');
  const [exp, setExp] = useState('');

  const [rPatient, setRPatient] = useState('');
  const [rDoctor, setRDoctor] = useState('');
  const [rUnits, setRUnits] = useState(1);

  const [btPatient, setBtPatient] = useState('');
  const [btType, setBtType] = useState('A+');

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
      get<Inv[]>('/blood-inventory', setInv),
      get<Req[]>('/blood-requests', setReqs),
      canRequest || canStock ? get<Patient[]>('/patients', setPatients) : Promise.resolve(),
      canRequest ? get<Doctor[]>('/doctors', setDoctors) : Promise.resolve(),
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

  function addUnit(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      await api.post('/blood-units', { bagNumber: bag, bloodType: bType, expiryDate: exp });
      setBag('');
    }, 'تم إضافة الوحدة');
  }

  function addRequest(e: FormEvent) {
    e.preventDefault();
    run(() => api.post('/blood-requests', { patientId: rPatient, doctorId: rDoctor, units: rUnits }), 'تم حجز الوحدات');
  }

  function setBloodType(e: FormEvent) {
    e.preventDefault();
    run(() => api.patch(`/patients/${btPatient}/blood-type`, { bloodType: btType }), 'تم تسجيل الفصيلة');
  }

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>بنك الدم</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24, gridTemplateColumns: '1fr 2fr' }}>
        <div style={{ display: 'grid', gap: 12, alignSelf: 'start' }}>
          {canStock && (
            <>
              <form onSubmit={addUnit} style={{ background: 'white', padding: 20, borderRadius: 12 }}>
                <h3 style={{ marginTop: 0 }}>استلام وحدة دم</h3>
                <input style={input} placeholder="رقم الكيس" value={bag} onChange={(e) => setBag(e.target.value)} required minLength={3} />
                <select style={{ ...input, marginTop: 6 }} value={bType} onChange={(e) => setBType(e.target.value)}>
                  {TYPES.map((t) => <option key={t}>{t}</option>)}
                </select>
                <label>تاريخ الصلاحية</label>
                <input style={input} type="date" value={exp} onChange={(e) => setExp(e.target.value)} required />
                <button style={btn}>إضافة</button>
              </form>
              <form onSubmit={setBloodType} style={{ background: 'white', padding: 20, borderRadius: 12 }}>
                <h3 style={{ marginTop: 0 }}>تسجيل فصيلة مريض</h3>
                <select style={input} value={btPatient} onChange={(e) => setBtPatient(e.target.value)} required>
                  <option value="">المريض</option>
                  {patients.map((p) => <option key={p.id} value={p.id}>{p.mrn} - {p.fullName} {p.bloodType ? `(${p.bloodType})` : ''}</option>)}
                </select>
                <select style={{ ...input, marginTop: 6 }} value={btType} onChange={(e) => setBtType(e.target.value)}>
                  {TYPES.map((t) => <option key={t}>{t}</option>)}
                </select>
                <button style={btn}>حفظ</button>
              </form>
            </>
          )}
          {canRequest && (
            <form onSubmit={addRequest} style={{ background: 'white', padding: 20, borderRadius: 12 }}>
              <h3 style={{ marginTop: 0 }}>طلب دم</h3>
              <select style={input} value={rPatient} onChange={(e) => setRPatient(e.target.value)} required>
                <option value="">المريض</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.mrn} - {p.fullName} {p.bloodType ? `(${p.bloodType})` : '(بدون فصيلة)'}</option>)}
              </select>
              <select style={{ ...input, marginTop: 6 }} value={rDoctor} onChange={(e) => setRDoctor(e.target.value)} required>
                <option value="">الدكتور</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.user?.fullName} - {d.specialization}</option>)}
              </select>
              <input style={{ ...input, marginTop: 6 }} type="number" min={1} max={10} value={rUnits} onChange={(e) => setRUnits(Number(e.target.value))} required />
              <button style={btn}>حجز</button>
            </form>
          )}
          {error && <p style={{ color: '#dc2626' }}>{error}</p>}
          {msg && <p style={{ color: '#16a34a' }}>{msg}</p>}
        </div>

        <div style={{ display: 'grid', gap: 24, alignSelf: 'start' }}>
          <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
            <h3 style={{ marginTop: 0 }}>المخزون المتاح</h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {TYPES.map((t) => {
                const row = inv.find((i) => i.bloodType === t);
                return (
                  <div key={t} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: '8px 14px', textAlign: 'center', color: row ? '#0f172a' : '#dc2626' }}>
                    <strong>{t}</strong>
                    <div>{row?.count ?? 0}</div>
                  </div>
                );
              })}
            </div>
          </section>

          <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
            <h3 style={{ marginTop: 0 }}>طلبات الدم</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ textAlign: 'right', borderBottom: '2px solid #e2e8f0' }}>
                  <th>المريض</th><th>الفصيلة</th><th>الوحدات</th><th>الحالة</th><th></th>
                </tr>
              </thead>
              <tbody>
                {reqs.map((r) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td>{r.patient.fullName}</td>
                    <td>{r.patientBloodType}</td>
                    <td>{r.units.map((u) => `${u.bagNumber} (${u.bloodType})`).join('، ')}</td>
                    <td>{statusNames[r.status]}</td>
                    <td>
                      {r.status === 'reserved' && canTransfuse && (
                        <button onClick={() => run(() => api.patch(`/blood-requests/${r.id}/transfuse`), 'تم تأكيد النقل')}>تأكيد النقل</button>
                      )}
                      {r.status === 'reserved' && (canStock || canRequest) && (
                        <button style={{ marginInlineStart: 4 }} onClick={() => run(() => api.patch(`/blood-requests/${r.id}/cancel`), 'تم الإلغاء')}>إلغاء</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {reqs.length === 0 && <p>لا توجد طلبات</p>}
          </section>
        </div>
      </main>
    </div>
  );
}