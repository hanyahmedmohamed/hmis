import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Test {
  id: string;
  name: string;
  unit: string;
  refMin: string | null;
  refMax: string | null;
}

interface OrderItem {
  id: string;
  value: string | null;
  abnormal: boolean;
  refMin: string | null;
  refMax: string | null;
  test: Test;
}

interface Order {
  id: string;
  status: 'ordered' | 'completed' | 'cancelled';
  createdAt: string;
  patient: { id: string; fullName: string; mrn: string };
  items: OrderItem[];
}

interface Patient { id: string; mrn: string; fullName: string }
interface Doctor { id: string; user?: { fullName: string }; specialization: string }

const statusNames = { ordered: 'في الانتظار', completed: 'مكتمل', cancelled: 'ملغي' };
const input = { padding: 8, width: '100%', boxSizing: 'border-box' as const };
const btn = { padding: 10, background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer', width: '100%', marginTop: 8 };

function errorText(err: unknown) {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
}

export default function Lab() {
  const { user } = useAuth();
  const role = user?.role;
  const canCatalog = role === 'admin' || role === 'lab_tech';
  const canOrder = role === 'admin' || role === 'doctor';
  const canEnter = role === 'admin' || role === 'lab_tech';

  const [tests, setTests] = useState<Test[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [tName, setTName] = useState('');
  const [tUnit, setTUnit] = useState('');
  const [tMin, setTMin] = useState('');
  const [tMax, setTMax] = useState('');

  const [oPatient, setOPatient] = useState('');
  const [oDoctor, setODoctor] = useState('');
  const [oTests, setOTests] = useState<string[]>([]);

  const [values, setValues] = useState<Record<string, string>>({});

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
      get<Order[]>('/lab-orders', setOrders),
      canCatalog || canOrder ? get<Test[]>('/lab-tests', setTests) : Promise.resolve(),
      canOrder ? get<Patient[]>('/patients', setPatients) : Promise.resolve(),
      canOrder ? get<Doctor[]>('/doctors', setDoctors) : Promise.resolve(),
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

  function addTest(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      const body: Record<string, string | number> = { name: tName, unit: tUnit };
      if (tMin !== '') body.refMin = Number(tMin);
      if (tMax !== '') body.refMax = Number(tMax);
      await api.post('/lab-tests', body);
      setTName(''); setTUnit(''); setTMin(''); setTMax('');
    }, 'تم إضافة التحليل');
  }

  function addOrder(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      await api.post('/lab-orders', { patientId: oPatient, doctorId: oDoctor, testIds: oTests });
      setOTests([]);
    }, 'تم طلب التحاليل');
  }

  function toggleTest(id: string) {
    setOTests(oTests.includes(id) ? oTests.filter((x) => x !== id) : [...oTests, id]);
  }

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>المعمل</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24, gridTemplateColumns: '1fr 2fr' }}>
        <div style={{ display: 'grid', gap: 24, alignSelf: 'start' }}>
          {canCatalog && (
            <form onSubmit={addTest} style={{ background: 'white', padding: 20, borderRadius: 12 }}>
              <h3 style={{ marginTop: 0 }}>تحليل جديد (كتالوج)</h3>
              <input style={input} placeholder="الاسم" value={tName} onChange={(e) => setTName(e.target.value)} required minLength={2} />
              <input style={{ ...input, marginTop: 6 }} placeholder="الوحدة (g/dL)" value={tUnit} onChange={(e) => setTUnit(e.target.value)} />
              <input style={{ ...input, marginTop: 6 }} type="number" step="any" placeholder="الحد الأدنى الطبيعي" value={tMin} onChange={(e) => setTMin(e.target.value)} />
              <input style={{ ...input, marginTop: 6 }} type="number" step="any" placeholder="الحد الأقصى الطبيعي" value={tMax} onChange={(e) => setTMax(e.target.value)} />
              <button style={btn}>إضافة</button>
            </form>
          )}
          {canOrder && (
            <form onSubmit={addOrder} style={{ background: 'white', padding: 20, borderRadius: 12 }}>
              <h3 style={{ marginTop: 0 }}>طلب تحاليل</h3>
              <select style={input} value={oPatient} onChange={(e) => setOPatient(e.target.value)} required>
                <option value="">المريض</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.mrn} - {p.fullName}</option>)}
              </select>
              <select style={{ ...input, marginTop: 6 }} value={oDoctor} onChange={(e) => setODoctor(e.target.value)} required>
                <option value="">الدكتور</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.user?.fullName} - {d.specialization}</option>)}
              </select>
              <p style={{ marginBottom: 4 }}>التحاليل:</p>
              {tests.map((t) => (
                <label key={t.id} style={{ display: 'block' }}>
                  <input type="checkbox" checked={oTests.includes(t.id)} onChange={() => toggleTest(t.id)} /> {t.name}
                </label>
              ))}
              <button style={btn} disabled={oTests.length === 0}>طلب</button>
            </form>
          )}
          {error && <p style={{ color: '#dc2626' }}>{error}</p>}
          {msg && <p style={{ color: '#16a34a' }}>{msg}</p>}
        </div>

        <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
          <h3 style={{ marginTop: 0 }}>طلبات المعمل</h3>
          {orders.map((o) => (
            <div key={o.id} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <strong>{o.patient.fullName} ({o.patient.mrn})</strong>
                <span>{statusNames[o.status]}</span>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <tbody>
                  {o.items.map((i) => (
                    <tr key={i.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td>{i.test.name}</td>
                      <td style={{ color: '#64748b' }}>
                        {i.test.refMin ?? '-'} إلى {i.test.refMax ?? '-'} {i.test.unit}
                      </td>
                      <td>
                        {i.value !== null ? (
                          <strong style={{ color: i.abnormal ? '#dc2626' : '#16a34a' }}>
                            {Number(i.value)} {i.test.unit} {i.abnormal && '⚠️'}
                          </strong>
                        ) : o.status === 'ordered' && canEnter ? (
                          <span style={{ display: 'flex', gap: 4 }}>
                            <input
                              type="number"
                              step="any"
                              style={{ width: 80, padding: 4 }}
                              value={values[i.id] ?? ''}
                              onChange={(e) => setValues({ ...values, [i.id]: e.target.value })}
                            />
                            <button
                              disabled={values[i.id] === undefined || values[i.id] === ''}
                              onClick={() => run(() => api.patch(`/lab-order-items/${i.id}/result`, { value: Number(values[i.id]) }), 'تم تسجيل النتيجة')}
                            >
                              حفظ
                            </button>
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {o.status === 'ordered' && canOrder && (
                <button style={{ marginTop: 8 }} onClick={() => run(() => api.patch(`/lab-orders/${o.id}/cancel`), 'تم إلغاء الطلب')}>
                  إلغاء الطلب
                </button>
              )}
            </div>
          ))}
          {orders.length === 0 && <p>لا توجد طلبات</p>}
        </section>
      </main>
    </div>
  );
}