import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

type Opt = { id: string; name: string };
type Enc = { id: string; fullName: string; mrn: string };
type Line = { id: string; doctor: string; item: string; store: string; batchNumber: string; expiryDate: string | null; qty: number; consumedQty: number; returnedQty: number; pendingQty: number; open: number };
type Settle = { id: string; type: 'consume' | 'return'; qty: number; status: string; invoiceId: string | null; storeId: string; doctor: string; item: string; patient: string | null };
type Data = { stores: Opt[]; receiveStores: string[]; doctors: Opt[]; stock: { storeId: string; itemId: string; name: string; qty: number }[]; lines: Line[]; settlements: Settle[]; inpatients: Enc[]; outpatients: Enc[] };

const none: Data = { stores: [], receiveStores: [], doctors: [], stock: [], lines: [], settlements: [], inpatients: [], outpatients: [] };
const empty = { doctorId: '', storeId: '', itemId: '', qty: '', note: '' };
const STATUS: Record<string, string> = { pending: 'في انتظار أمين المخزن', done: 'تم', rejected: 'مرفوض', cancelled: 'ملغي' };
const errMsg = (e: unknown) => String((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'حصل خطأ');

export default function Custody() {
  const [data, setData] = useState<Data>(none);
  const [f, setF] = useState(empty);
  const [rows, setRows] = useState<Record<string, { qty?: string; enc?: string }>>({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => { api.get('/custody').then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e))); };
  useEffect(load, []);
  const send = async (method: 'post' | 'patch', url: string, body: object, done?: () => void) => {
    setBusy(true);
    try { await api[method](url, body); setMsg('تم'); done?.(); load(); } catch (e) { setMsg(errMsg(e)); }
    setBusy(false);
  };
  const set = (id: string, v: { qty?: string; enc?: string }) => setRows((r) => ({ ...r, [id]: { ...r[id], ...v } }));
  const clear = (id: string) => () => setRows((r) => ({ ...r, [id]: {} }));
  const consume = (id: string) => {
    const [kind, refId] = (rows[id].enc ?? '').split(':');
    send('post', '/custody/consume', { lineId: id, qty: Number(rows[id].qty), kind, refId }, clear(id));
  };
  const encOptions = (label: string, kind: string, list: Enc[]) => (
    <optgroup label={label}>
      {list.map((e) => <option key={e.id} value={`${kind}:${e.id}`}>{e.fullName} ({e.mrn})</option>)}
    </optgroup>
  );

  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>عهد الأطباء وتسويتها</h1><Link to="/stock">المخازن</Link></header>
      {msg && <p>{msg}</p>}

      {data.stores.length > 0 && (
        <>
          <h3>تسليم عهدة</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <select value={f.doctorId} onChange={(e) => setF({ ...f, doctorId: e.target.value })}>
              <option value="">الطبيب</option>
              {data.doctors.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <select value={f.storeId} onChange={(e) => setF({ ...f, storeId: e.target.value, itemId: '' })}>
              <option value="">المخزن</option>
              {data.stores.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <select value={f.itemId} onChange={(e) => setF({ ...f, itemId: e.target.value })}>
              <option value="">الصنف</option>
              {data.stock.filter((s) => s.storeId === f.storeId).map((s) => <option key={s.itemId} value={s.itemId}>{s.name} (رصيد {s.qty})</option>)}
            </select>
            <input type="number" min={1} placeholder="الكمية" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
            <input placeholder="ملاحظة" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
            <button disabled={busy || !f.doctorId || !f.storeId || !f.itemId || !f.qty}
              onClick={() => send('post', '/custody', { ...f, qty: Number(f.qty), note: f.note || undefined }, () => setF(empty))}>تسليم</button>
          </div>
        </>
      )}

      <h3>أرصدة العهد والتسوية</h3>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%' }}>
          <thead><tr><th>الطبيب</th><th>الصنف</th><th>المخزن</th><th>التشغيلة / الصلاحية</th><th>مستلم</th><th>مستهلك</th><th>مرتجع</th><th>معلق</th><th>المتبقي</th><th>تسوية</th></tr></thead>
          <tbody>
            {data.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.doctor}</td><td>{l.item}</td><td>{l.store}</td><td>{l.batchNumber || '-'} {l.expiryDate ?? ''}</td>
                <td>{l.qty}</td><td>{l.consumedQty}</td><td>{l.returnedQty}</td><td>{l.pendingQty}</td><td>{l.open}</td>
                <td>
                  {l.open > 0 && (
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      <input type="number" min={1} max={l.open} placeholder="الكمية" style={{ width: 70 }} value={rows[l.id]?.qty ?? ''} onChange={(e) => set(l.id, { qty: e.target.value })} />
                      <select value={rows[l.id]?.enc ?? ''} onChange={(e) => set(l.id, { enc: e.target.value })}>
                        <option value="">المريض</option>
                        {encOptions('داخلي', 'inpatient', data.inpatients)}
                        {encOptions('خارجي', 'outpatient', data.outpatients)}
                      </select>
                      <button disabled={busy || !rows[l.id]?.qty || !rows[l.id]?.enc} onClick={() => consume(l.id)}>استهلاك</button>
                      <button disabled={busy || !rows[l.id]?.qty} onClick={() => send('post', '/custody/return', { lineId: l.id, qty: Number(rows[l.id].qty) }, clear(l.id))}>ارتجاع للمخزن</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>حركات التسوية</h3>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%' }}>
          <thead><tr><th>النوع</th><th>الطبيب</th><th>الصنف</th><th>الكمية</th><th>المريض</th><th>الحالة</th><th></th></tr></thead>
          <tbody>
            {data.settlements.map((t) => (
              <tr key={t.id}>
                <td>{t.type === 'consume' ? 'استهلاك' : 'ارتجاع'}</td><td>{t.doctor}</td><td>{t.item}</td><td>{t.qty}</td><td>{t.patient ?? '-'}</td>
                <td>{t.invoiceId ? 'نزل في فاتورة' : STATUS[t.status]}</td>
                <td>
                  {t.status === 'pending' && data.receiveStores.includes(t.storeId) && (
                    <>
                      <button disabled={busy} onClick={() => send('patch', `/custody/return/${t.id}`, { approve: true })}>اعتماد</button>
                      <button disabled={busy} onClick={() => send('patch', `/custody/return/${t.id}`, { approve: false })}>رفض</button>
                    </>
                  )}
                  {t.type === 'consume' && t.status === 'done' && !t.invoiceId && (
                    <button disabled={busy} onClick={() => send('patch', `/custody/consume/${t.id}/cancel`, {})}>إلغاء</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
