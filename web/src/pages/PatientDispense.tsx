import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Store { id: string; name: string; kind?: string }
interface Opt { id: string; name: string }
interface Visit { id: string; type: string; complaint: string; fullName: string; mrn: string }
interface Adm { id: string; fullName: string; mrn: string; ward: string; bed: string }
interface Order {
  id: string; kind: string; status: string; note: string | null; createdBy: string; createdAt: string;
  fullName: string; mrn: string; complaint: string | null; ward: string | null; bed: string | null;
  lines: { id: string; item: string; qty: number; dispensedQty: number; instructions: string | null }[] | null;
}
interface Line { itemId: string; qty: number; instructions: string }

const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function PatientDispense() {
  const [stores, setStores] = useState<Store[]>([]);
  const [items, setItems] = useState<Opt[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [adms, setAdms] = useState<Adm[]>([]);
  const [storeId, setStoreId] = useState('');
  const [kind, setKind] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const [dKind, setDKind] = useState<'outpatient' | 'inpatient'>('outpatient');
  const [dRef, setDRef] = useState('');
  const [dNote, setDNote] = useState('');
  const [dLines, setDLines] = useState<Line[]>([{ itemId: '', qty: 1, instructions: '' }]);
  const [msg, setMsg] = useState('');

  const load = () =>
    api.get('/patient-orders', { params: { open: 1, ...(kind ? { kind } : {}) } })
      .then((r) => { setOrders(r.data); setQtys({}); }).catch((e) => setMsg(errMsg(e)));

  const loadOptions = () =>
    api.get('/patient-orders/options').then((r) => {
      const mine = (r.data.stores as Store[]).filter((s) => (r.data.issueStoreIds as string[]).includes(s.id));
      setStores(mine);
      setItems(r.data.items); setVisits(r.data.visits); setAdms(r.data.admissions);
      setStoreId((cur) => cur || mine[0]?.id || '');
    }).catch((e) => setMsg(errMsg(e)));

  useEffect(() => { loadOptions(); }, []);
  useEffect(() => { load(); }, [kind]);

  const setLine = (i: number, p: Partial<Line>) => setDLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...p } : l)));

  async function dispense(ord: Order, all: boolean) {
    const ls = (ord.lines ?? [])
      .map((l) => ({ lineId: l.id, qty: all ? l.qty - l.dispensedQty : Number(qtys[l.id] ?? 0) }))
      .filter((x) => x.qty > 0);
    if (!ls.length) return setMsg('اكتب الكمية اللي هتصرفها');
    try {
      await api.post(`/patient-orders/${ord.id}/dispense`, { storeId, lines: ls });
      setMsg('تم الصرف');
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  async function direct() {
    const ok = dLines.filter((l) => l.itemId && l.qty > 0).map((l) => ({ itemId: l.itemId, qty: l.qty, instructions: l.instructions || undefined }));
    if (!storeId) return setMsg('اختار المخزن أو الصيدلية');
    if (!dRef) return setMsg('اختار المريض');
    if (!ok.length) return setMsg('ضيف صنف واحد على الأقل');
    try {
      await api.post('/patient-orders/direct', { kind: dKind, refId: dRef, note: dNote || undefined, storeId, lines: ok });
      setMsg('تم الصرف المباشر');
      setDLines([{ itemId: '', qty: 1, instructions: '' }]); setDNote(''); setDRef('');
      load(); loadOptions();
    } catch (err) { setMsg(errMsg(err)); }
  }

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', padding: 24 }}>
      <Link to="/stock">القايمة</Link>
      <h2>صرف أوردرات المرضى</h2>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      {stores.length ? (
        <div>
          الصرف من:{' '}
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            {stores.map((s) => <option key={s.id} value={s.id}>{s.kind === 'pharmacy' ? '💊 ' : ''}{s.name}</option>)}
          </select>
        </div>
      ) : <p>مفيش مخزن أو صيدلية متحددة ليك بصلاحية "صرف". كلّم الأدمن.</p>}

      {stores.length > 0 && (
        <div style={{ border: '1px solid #2563eb', borderRadius: 6, padding: 12, marginTop: 12 }}>
          <h3 style={{ marginTop: 0 }}>صرف مباشر (من غير أوردر)</h3>
          <select value={dKind} onChange={(e) => { setDKind(e.target.value as 'outpatient' | 'inpatient'); setDRef(''); }}>
            <option value="outpatient">خارجي</option>
            <option value="inpatient">داخلي</option>
          </select>{' '}
          <select value={dRef} onChange={(e) => setDRef(e.target.value)}>
            <option value="">اختار المريض</option>
            {dKind === 'outpatient'
              ? visits.map((v) => <option key={v.id} value={v.id}>{v.mrn} - {v.fullName} ({v.type === 'emergency' ? 'طوارئ' : 'عيادة'}: {v.complaint})</option>)
              : adms.map((a) => <option key={a.id} value={a.id}>{a.mrn} - {a.fullName} ({a.ward} / سرير {a.bed})</option>)}
          </select>{' '}
          <input placeholder="ملاحظات" value={dNote} onChange={(e) => setDNote(e.target.value)} />
          {dLines.map((l, i) => (
            <div key={i} style={{ marginTop: 6 }}>
              <select value={l.itemId} onChange={(e) => setLine(i, { itemId: e.target.value })}>
                <option value="">الصنف (دواء أو مستلزم)</option>
                {items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
              </select>{' '}
              <input type="number" min={1} value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} />{' '}
              <input placeholder="تعليمات" value={l.instructions} onChange={(e) => setLine(i, { instructions: e.target.value })} />
              {dLines.length > 1 && <button type="button" onClick={() => setDLines((ls) => ls.filter((_, idx) => idx !== i))}>حذف</button>}
            </div>
          ))}
          <div style={{ marginTop: 6 }}>
            <button type="button" onClick={() => setDLines((ls) => [...ls, { itemId: '', qty: 1, instructions: '' }])}>+ صنف</button>{' '}
            <button type="button" onClick={direct}>اصرف الآن</button>
          </div>
        </div>
      )}

      <h3>أوردرات مستنية الصرف</h3>
      <div>
        النوع:{' '}
        <select value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">الكل</option>
          <option value="outpatient">خارجي</option>
          <option value="inpatient">داخلي</option>
        </select>{' '}
        <button onClick={load}>تحديث</button>
      </div>
      {orders.length === 0 && <p>مفيش أوردرات مستنية صرف.</p>}
      {orders.map((ord) => (
        <div key={ord.id} style={{ border: '1px solid #ccc', borderRadius: 6, padding: 12, marginTop: 12 }}>
          <div>
            <b>{ord.kind === 'inpatient' ? 'داخلي' : 'خارجي'}</b> — <b>{ord.mrn} - {ord.fullName}</b>
            {ord.ward ? ` (${ord.ward} / سرير ${ord.bed})` : ord.complaint ? ` (${ord.complaint})` : ''} — {new Date(ord.createdAt).toLocaleDateString('ar-EG')} — {ord.createdBy}
            {ord.status === 'partial' && ' — صرف جزئي'}
          </div>
          {ord.note && <div>ملاحظات: {ord.note}</div>}
          <table style={{ width: '100%', textAlign: 'right', marginTop: 6 }}>
            <thead><tr><th>الصنف</th><th>المطلوب</th><th>المصروف</th><th>المتبقي</th><th>تعليمات</th><th>اصرف الآن</th></tr></thead>
            <tbody>
              {(ord.lines ?? []).map((l) => {
                const left = l.qty - l.dispensedQty;
                return (
                  <tr key={l.id}>
                    <td>{l.item}</td><td>{l.qty}</td><td>{l.dispensedQty}</td><td>{left}</td><td>{l.instructions}</td>
                    <td>{left > 0 && <input type="number" min={0} max={left} style={{ width: 70 }} value={qtys[l.id] ?? ''} onChange={(e) => setQtys((q) => ({ ...q, [l.id]: e.target.value }))} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {stores.length > 0 && (
            <div style={{ marginTop: 6 }}>
              <button onClick={() => dispense(ord, false)}>صرف الكميات المكتوبة</button>{' '}
              <button onClick={() => dispense(ord, true)}>صرف كل المتبقي</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}