import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Img { id: string; originalName: string; mimeType: string }
interface Order {
  id: string;
  modality: 'xray' | 'ct' | 'mri' | 'ultrasound';
  bodyPart: string;
  clinicalNotes: string | null;
  status: 'ordered' | 'reported' | 'cancelled';
  findings: string | null;
  impression: string | null;
  patient: { fullName: string; mrn: string };
  images: Img[];
}
interface Patient { id: string; mrn: string; fullName: string }
interface Doctor { id: string; user?: { fullName: string }; specialization: string }

const modalityNames = { xray: 'أشعة سينية', ct: 'مقطعية', mri: 'رنين', ultrasound: 'سونار' };
const statusNames = { ordered: 'في الانتظار', reported: 'تم التقرير', cancelled: 'ملغي' };
const input = { padding: 8, width: '100%', boxSizing: 'border-box' as const };
const btn = { padding: 10, background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer', width: '100%', marginTop: 8 };

function errorText(err: unknown) {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
}

export default function Radiology() {
  const { user, hasRole } = useAuth();
  const role = user?.role;
  const canOrder = role === 'admin' || hasRole('doctor');
  const canRad = role === 'admin' || hasRole('radiologist');

  const [orders, setOrders] = useState<Order[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [oPatient, setOPatient] = useState('');
  const [oDoctor, setODoctor] = useState('');
  const [oModality, setOModality] = useState('xray');
  const [oPart, setOPart] = useState('');
  const [oService, setOService] = useState('');
  const [search, setSearch] = useState('');
  const [services, setServices] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    if (!canOrder) return;
    api.get('/charges/services', { params: { category: 'أشعة', q: search } })
      .then((r) => setServices(r.data))
      .catch((err) => setError(errorText(err)));
  }, [search, canOrder]);

  const [findings, setFindings] = useState<Record<string, string>>({});
  const [impression, setImpression] = useState<Record<string, string>>({});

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
      get<Order[]>('/radiology-orders', setOrders),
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

  function addOrder(e: FormEvent) {
    e.preventDefault();
    run(async () => {
      await api.post('/radiology-orders', { patientId: oPatient, doctorId: oDoctor, modality: oModality, bodyPart: oPart, serviceId: oService });
      setOPart('');
      setOService('');
    }, 'تم طلب الأشعة');
  }

  function upload(orderId: string, file: File | undefined) {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    run(() => api.post(`/radiology-orders/${orderId}/images`, form), 'تم رفع الصورة');
  }

  // الصورة محمية بتوكن، فبنحمّلها بـ axios ونفتحها في تبويب جديد
  async function openImage(img: Img) {
    try {
      const res = await api.get(`/radiology-images/${img.id}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data as Blob);
      window.open(url, '_blank');
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <div dir="rtl" style={{ minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>الأشعة</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24, gridTemplateColumns: canOrder ? '1fr 2fr' : '1fr' }}>
        <div style={{ display: 'grid', gap: 12, alignSelf: 'start' }}>
          {canOrder && (
            <form onSubmit={addOrder} style={{ background: 'white', padding: 20, borderRadius: 12 }}>
              <h3 style={{ marginTop: 0 }}>طلب أشعة</h3>
              <select style={input} value={oPatient} onChange={(e) => setOPatient(e.target.value)} required>
                <option value="">المريض</option>
                {patients.map((p) => <option key={p.id} value={p.id}>{p.mrn} - {p.fullName}</option>)}
              </select>
              <select style={{ ...input, marginTop: 6 }} value={oDoctor} onChange={(e) => setODoctor(e.target.value)} required>
                <option value="">الدكتور</option>
                {doctors.map((d) => <option key={d.id} value={d.id}>{d.user?.fullName} - {d.specialization}</option>)}
              </select>
              <select style={{ ...input, marginTop: 6 }} value={oModality} onChange={(e) => setOModality(e.target.value)}>
                {Object.entries(modalityNames).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <input style={{ ...input, marginTop: 6 }} placeholder="منطقة الجسم (صدر، ركبة...)" value={oPart} onChange={(e) => setOPart(e.target.value)} required minLength={2} />
              <input style={{ ...input, marginTop: 6 }} placeholder="ابحث عن الخدمة في قايمة الأسعار" value={search} onChange={(e) => setSearch(e.target.value)} />
              <select style={{ ...input, marginTop: 6 }} value={oService} onChange={(e) => setOService(e.target.value)} required>
                <option value="">اختر الخدمة (للحساب)</option>
                {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button style={btn}>طلب</button>
            </form>
          )}
          {error && <p style={{ color: '#dc2626' }}>{error}</p>}
          {msg && <p style={{ color: '#16a34a' }}>{msg}</p>}
        </div>

        <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
          <h3 style={{ marginTop: 0 }}>طلبات الأشعة</h3>
          {orders.map((o) => (
            <div key={o.id} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <strong>{o.patient.fullName} ({o.patient.mrn})</strong>
                <span>{statusNames[o.status]}</span>
              </div>
              <p style={{ margin: '6px 0' }}>{modalityNames[o.modality]} - {o.bodyPart}</p>

              {o.images.map((img) => (
                <button key={img.id} onClick={() => openImage(img)} style={{ marginInlineEnd: 6 }}>
                  📎 {img.originalName}
                </button>
              ))}

              {o.status === 'ordered' && canRad && (
                <div style={{ marginTop: 8 }}>
                  <input type="file" accept=".jpg,.jpeg,.png,.pdf" onChange={(e) => { upload(o.id, e.target.files?.[0]); e.target.value = ''; }} />
                  {o.images.length > 0 && (
                    <div style={{ marginTop: 8 }}>
                      <textarea style={input} placeholder="النتائج (Findings)" value={findings[o.id] ?? ''} onChange={(e) => setFindings({ ...findings, [o.id]: e.target.value })} />
                      <textarea style={{ ...input, marginTop: 6 }} placeholder="الانطباع (Impression)" value={impression[o.id] ?? ''} onChange={(e) => setImpression({ ...impression, [o.id]: e.target.value })} />
                      <button
                        style={btn}
                        disabled={(findings[o.id] ?? '').length < 3 || (impression[o.id] ?? '').length < 3}
                        onClick={() => run(() => api.patch(`/radiology-orders/${o.id}/report`, { findings: findings[o.id], impression: impression[o.id] }), 'تم حفظ التقرير')}
                      >
                        حفظ التقرير
                      </button>
                    </div>
                  )}
                </div>
              )}

              {o.status === 'reported' && (
                <div style={{ background: '#f8fafc', padding: 8, borderRadius: 6, marginTop: 8 }}>
                  <div><strong>النتائج:</strong> {o.findings}</div>
                  <div><strong>الانطباع:</strong> {o.impression}</div>
                </div>
              )}

              {o.status === 'ordered' && canOrder && (
                <button style={{ marginTop: 8 }} onClick={() => run(() => api.patch(`/radiology-orders/${o.id}/cancel`), 'تم إلغاء الطلب')}>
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