import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Opt { id: string; name: string }
interface Visit { id: string; type: string; complaint: string; fullName: string; mrn: string }
interface Adm { id: string; fullName: string; mrn: string; ward: string; bed: string }
interface Options { items: Opt[]; visits: Visit[]; admissions: Adm[] }
interface Order {
  id: string; status: string; note: string | null; createdBy: string; createdAt: string;
  fullName: string; mrn: string; complaint: string | null; ward: string | null; bed: string | null;
  lines: { id: string; item: string; qty: number; dispensedQty: number; instructions: string | null }[] | null;
}
interface Line { itemId: string; qty: number; instructions: string }

const STATUS: Record<string, string> = { pending: 'مستني صرف', partial: 'صرف جزئي', dispensed: 'تم الصرف', cancelled: 'ملغي' };
const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function PatientOrders({ kind }: { kind: 'outpatient' | 'inpatient' }) {
  const [o, setO] = useState<Options | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [refId, setRefId] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([{ itemId: '', qty: 1, instructions: '' }]);
  const [msg, setMsg] = useState('');

  const loadOrders = () => api.get('/patient-orders', { params: { kind } }).then((r) => setOrders(r.data)).catch((e) => setMsg(errMsg(e)));
  const loadOptions = () => api.get('/patient-orders/options').then((r) => setO(r.data)).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { setRefId(''); loadOptions(); loadOrders(); }, [kind]);

  const setLine = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...p } : l)));
  if (!o) return <p style={{ padding: 24 }}>{msg || 'جارٍ التحميل...'}</p>;

  async function create() {
    const ok = lines.filter((l) => l.itemId && l.qty > 0).map((l) => ({ itemId: l.itemId, qty: l.qty, instructions: l.instructions || undefined }));
    if (!refId) return setMsg(kind === 'outpatient' ? 'اختار المريض' : 'اختار المريض المحجوز');
    if (!ok.length) return setMsg('ضيف صنف واحد على الأقل');
    try {
      await api.post('/patient-orders', { kind, refId, note: note || undefined, lines: ok });
      setMsg('تم تسجيل الأوردر، هيظهر في شاشة الصرف');
      setLines([{ itemId: '', qty: 1, instructions: '' }]); setNote('');
      loadOrders(); loadOptions();
    } catch (err) { setMsg(errMsg(err)); }
  }
  async function cancel(id: string) {
    try { await api.patch(`/patient-orders/${id}/cancel`); setMsg('تم الإلغاء'); loadOrders(); } catch (err) { setMsg(errMsg(err)); }
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>{kind === 'outpatient' ? 'أوردر مريض — الخارجي' : 'أوردر مريض — الداخلي'}</h1>
        <Link to="/stock">القايمة</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      <h3>أوردر جديد</h3>
      <select value={refId} onChange={(e) => setRefId(e.target.value)}>
        <option value="">{kind === 'outpatient' ? 'اختار المريض (زيارة مفتوحة)' : 'اختار المريض (محجوز)'}</option>
        {kind === 'outpatient'
          ? o.visits.map((v) => <option key={v.id} value={v.id}>{v.mrn} - {v.fullName} ({v.type === 'emergency' ? 'طوارئ' : 'عيادة'}: {v.complaint})</option>)
          : o.admissions.map((a) => <option key={a.id} value={a.id}>{a.mrn} - {a.fullName} ({a.ward} / سرير {a.bed})</option>)}
      </select>{' '}
      <input placeholder="ملاحظات" value={note} onChange={(e) => setNote(e.target.value)} />
      {lines.map((l, i) => (
        <div key={i} style={{ marginTop: 6 }}>
          <select value={l.itemId} onChange={(e) => setLine(i, { itemId: e.target.value })}>
            <option value="">الصنف (دواء أو مستلزم)</option>
            {o.items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
          </select>{' '}
          <input type="number" min={1} value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} />{' '}
          <input placeholder="تعليمات" value={l.instructions} onChange={(e) => setLine(i, { instructions: e.target.value })} />
          {lines.length > 1 && <button type="button" onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))}>حذف</button>}
        </div>
      ))}
      <div style={{ marginTop: 6 }}>
        <button type="button" onClick={() => setLines((ls) => [...ls, { itemId: '', qty: 1, instructions: '' }])}>+ صنف</button>{' '}
        <button type="button" onClick={create}>تسجيل الأوردر</button>
      </div>

      <h3>الأوردرات</h3>
      {orders.map((ord) => (
        <div key={ord.id} style={{ border: '1px solid #ccc', borderRadius: 6, padding: 12, marginBottom: 12 }}>
          <div>
            <b>{ord.mrn} - {ord.fullName}</b>
            {ord.ward ? ` (${ord.ward} / سرير ${ord.bed})` : ord.complaint ? ` (${ord.complaint})` : ''} — {new Date(ord.createdAt).toLocaleDateString('ar-EG')} — {ord.createdBy} — <b>{STATUS[ord.status] ?? ord.status}</b>
          </div>
          {ord.note && <div>ملاحظات: {ord.note}</div>}
          <div>{(ord.lines ?? []).map((l) => `${l.item} ${l.dispensedQty}/${l.qty}`).join('، ')}</div>
          {ord.status === 'pending' && <button style={{ marginTop: 6 }} onClick={() => cancel(ord.id)}>إلغاء</button>}
        </div>
      ))}
    </div>
  );
}