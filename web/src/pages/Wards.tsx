import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Patient {
  id: string;
  mrn: string;
  fullName: string;
  companyId: string | null;
}

interface Bed {
  id: string;
  number: string;
  status: 'available' | 'occupied' | 'maintenance';
  room: { name: string; floor: { name: string }; type: { name: string } };
}

interface Admission {
  id: string;
  admittedAt: string;
  dailyRate: string;
  reason: string | null;
  patient: Patient;
  bed: Bed;
  operation: { name: string }[] | null;
}

const bedLabel = (b: Bed) => `${b.room.floor.name} / ${b.room.name} / سرير ${b.number} (${b.room.type.name})`;
interface Statement { usage: { label: string; used: string; limit: string }[]; days: number; total: string; lines: { description: string; quantity: number; unitPrice: string; total: string }[] }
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
  const { user } = useAuth();
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [companyId, setCompanyId] = useState('');
  const [lists, setLists] = useState<{ id: string; name: string }[]>([]);
  const [quote, setQuote] = useState<{ total: string; lines: { name: string; quantity: number; unitPrice: string }[] } | null>(null);
  const [quoteError, setQuoteError] = useState('');
  const [statement, setStatement] = useState<(Statement & { patient: string }) | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [patientId, setPatientId] = useState('');
  const [bedId, setBedId] = useState('');
  const [reason, setReason] = useState('');
  const [operations, setOperations] = useState<{ serviceId: string; name: string }[]>([]);
  const [transferTo, setTransferTo] = useState<Record<string, string>>({});

  async function load() {
    try {
      const [s, a, p] = await Promise.all([
        api.get('/stay/setup'),
        api.get('/admissions', { params: { open: true } }),
        api.get('/patients'),
      ]);
      const { floors, rooms, types } = s.data;
      const byId = <T extends { id: string }>(list: T[], id: string) => list.find((x) => x.id === id)!;
      setBeds(s.data.beds.map((b: { id: string; number: string; status: Bed['status']; roomId: string }) => {
        const room = byId<{ id: string; name: string; floorId: string; typeId: string }>(rooms, b.roomId);
        return { ...b, room: { name: room.name, floor: byId<{ id: string; name: string }>(floors, room.floorId), type: byId<{ id: string; name: string }>(types, room.typeId) } };
      }));
      setCompanies(s.data.companies);
      setLists(s.data.lists);
      setOperations(s.data.operations);
      setAdmissions(a.data);
      setPatients(p.data);
    } catch (err) {
      // بنظهر الطلب اللي وقع وسببه بدل رسالة عامة
      const e = err as { message?: string; config?: { url?: string }; response?: { status?: number } };
      setError(`تعذّر تحميل البيانات: ${e.config?.url ?? ''} ${e.response?.status ?? ''} - ${e.response ? errorText(err) : e.message}`);
    }
  }

  useEffect(() => {
    load();
  }, []);

  // القيمة: "c:<شركة>" أو "l:<قايمة نقدي>" أو فاضي للقايمة الأساسية
  const payer = {
    companyId: companyId.startsWith('c:') ? companyId.slice(2) : undefined,
    listId: companyId.startsWith('l:') ? companyId.slice(2) : undefined,
  };

  useEffect(() => {
    setQuote(null);
    setQuoteError('');
    if (!bedId) return;
    let stale = false;
    api.get('/stay/quote', { params: { bedId, ...payer } })
      .then((r) => { if (!stale) setQuote(r.data); })
      .catch((err) => { if (!stale) setQuoteError(errorText(err)); });
    return () => { stale = true; };
  }, [bedId, companyId]);

  const freeBeds = beds.filter((b) => b.status === 'available');

  async function handleAdmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      await api.post('/admissions', { patientId, bedId, ...payer, reason: reason || undefined });
      setMsg('تم دخول المريض');
      setPatientId('');
      setBedId('');
      setCompanyId('');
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

  async function changeOperation(fn: () => Promise<unknown>) {
    setError('');
    setMsg('');
    setStatement(null);
    try {
      await fn();
      setMsg('تم تعديل العمليات');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function showStatement(a: Admission) {
    setError('');
    try {
      const res = await api.get(`/admissions/${a.id}/charges`);
      setStatement({ ...res.data, patient: a.patient.fullName });
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function handleMoney(id: string, kind: 'deposits' | 'refunds') {
    setError('');
    setMsg('');
    try {
      const { data } = await api.get(`/admissions/${id}/deposits`);
      const value = prompt(`الرصيد تحت الحساب: ${data.balance}\n${kind === 'deposits' ? 'المبلغ المدفوع' : 'المبلغ المرتجع'}:`);
      if (!value) return;
      const res = await api.post(`/admissions/${id}/${kind}`, { amount: Number(value) });
      setMsg(`تم. إيصال رقم ${res.data.number} بمبلغ ${res.data.amount}`);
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
      const { applied, surplus, due } = res.data.deposit;
      setMsg(`تم الخروج. الفاتورة ${res.data.invoice.number} بإجمالي ${res.data.invoice.total}. اتخصم ${applied}، الباقي على المريض ${due}`);
      if (Number(surplus) > 0 && confirm(`للمريض فايض ${surplus}. تسجل رده دلوقتي؟`)) {
        await api.post(`/admissions/${id}/refunds`, { amount: Number(surplus) });
      }
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <div dir="rtl" style={{ minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>الأسرّة والدخول</strong>
        <span style={{ display: 'flex', gap: 16 }}>
          {user?.role === 'admin' && <Link to="/rooms" style={{ color: 'white' }}>الأدوار والغرف وأنواع الإقامة</Link>}
          <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
        </span>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24, gridTemplateColumns: '1fr 2fr' }}>
        <div style={{ display: 'grid', gap: 24, alignSelf: 'start' }}>
          <form onSubmit={handleAdmit} style={{ background: 'white', padding: 20, borderRadius: 12 }}>
            <h3 style={{ marginTop: 0 }}>دخول مريض</h3>
            <label>المريض</label>
            <select style={input} value={patientId} onChange={(e) => {
              setPatientId(e.target.value);
              // الفئة المالية بتيجي من ملف المريض
              const c = patients.find((p) => p.id === e.target.value)?.companyId;
              setCompanyId(c ? `c:${c}` : '');
            }} required>
              <option value="">اختر مريض</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.mrn} - {p.fullName}</option>
              ))}
            </select>
            <label>السرير</label>
            <select style={input} value={bedId} onChange={(e) => setBedId(e.target.value)} required>
              <option value="">اختر سرير متاح</option>
              {freeBeds.map((b) => (
                <option key={b.id} value={b.id}>{bedLabel(b)}</option>
              ))}
            </select>
            <label>قايمة الأسعار</label>
            <select style={input} value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
              <option value="">نقدي (القايمة الأساسية)</option>
              {lists.map((l) => <option key={l.id} value={`l:${l.id}`}>نقدي - {l.name}</option>)}
              {companies.map((c) => <option key={c.id} value={`c:${c.id}`}>شركة - {c.name}</option>)}
            </select>
            {quoteError && <p style={{ color: '#dc2626' }}>{quoteError}</p>}
            {quote && (
              <div style={{ background: '#f1f5f9', padding: 8, margin: '8px 0', borderRadius: 6 }}>
                <strong>اليوم الواحد: {quote.total}</strong>
                {quote.lines.map((l, i) => <div key={i}>{l.name} × {l.quantity} = {(l.quantity * Number(l.unitPrice)).toFixed(2)}</div>)}
              </div>
            )}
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
                <span>{bedLabel(b)}</span>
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
                  <td>
                    {a.patient.fullName}
                    {a.operation?.map((o, i) => (
                      <div key={i}>
                        عملية {o.name}{' '}
                        {user?.role === 'admin' && <button onClick={() => { if (confirm('تأكيد حذف العملية؟')) changeOperation(() => api.delete(`/admissions/${a.id}/operations/${i}`)); }}>×</button>}
                      </div>
                    ))}
                    {(user?.role === 'admin' || user?.role === 'receptionist') && (
                      <select value="" onChange={(e) => {
                        const op = operations.find((o) => o.serviceId === e.target.value);
                        if (op && confirm(`تسجيل عملية ${op.name} للمريض ${a.patient.fullName}؟`)) changeOperation(() => api.post(`/admissions/${a.id}/operations/${op.serviceId}`));
                      }}>
                        <option value="">+ عملية...</option>
                        {operations.map((o) => <option key={o.serviceId} value={o.serviceId}>{o.name}</option>)}
                      </select>
                    )}
                  </td>
                  <td>{bedLabel(a.bed)}</td>
                  <td>{new Date(a.admittedAt).toLocaleDateString('ar-EG')}</td>
                  <td>
                    <span style={{ display: 'flex', gap: 4 }}>
                      <select value={transferTo[a.id] ?? ''} onChange={(e) => setTransferTo({ ...transferTo, [a.id]: e.target.value })}>
                        <option value="">سرير...</option>
                        {freeBeds.map((b) => (
                          <option key={b.id} value={b.id}>{bedLabel(b)}</option>
                        ))}
                      </select>
                      <button onClick={() => handleTransfer(a.id)} disabled={!transferTo[a.id]}>نقل</button>
                    </span>
                  </td>
                  <td>
                    <button onClick={() => showStatement(a)}>الحساب</button>{' '}
                    {(user?.role === 'admin' || user?.role === 'receptionist') && (
                      <>
                        <button onClick={() => handleMoney(a.id, 'deposits')}>تحت الحساب</button>{' '}
                        <button onClick={() => handleMoney(a.id, 'refunds')}>رد</button>{' '}
                      </>
                    )}
                    <button onClick={() => handleDischarge(a.id)} style={{ color: '#dc2626', background: 'none', border: '1px solid #dc2626', borderRadius: 6, cursor: 'pointer' }}>
                      خروج
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {admissions.length === 0 && <p>لا يوجد مرضى مقيمين</p>}
          {statement && (
            <div style={{ marginTop: 16 }}>
              <h4>حساب {statement.patient} لحد دلوقتي: {statement.days} يوم، الإجمالي {statement.total}</h4>
              {statement.usage.map((u) => {
                const rest = Number(u.limit) - Number(u.used);
                return (
                  <p key={u.label} style={{ color: rest < 0 ? '#dc2626' : '#0f172a' }}>
                    {u.label}: {u.used} من {u.limit} ({rest < 0 ? `زيادة ${(-rest).toFixed(2)}` : `متبقي ${rest.toFixed(2)}`})
                  </p>
                );
              })}
              <table style={{ width: '100%', textAlign: 'right' }}>
                <thead><tr><th>البند</th><th>العدد</th><th>السعر</th><th>الإجمالي</th></tr></thead>
                <tbody>
                  {statement.lines.map((l, i) => (
                    <tr key={i}><td>{l.description}</td><td>{l.quantity}</td><td>{l.unitPrice}</td><td>{l.total}</td></tr>
                  ))}
                </tbody>
              </table>
              <button onClick={() => setStatement(null)}>إغلاق</button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}