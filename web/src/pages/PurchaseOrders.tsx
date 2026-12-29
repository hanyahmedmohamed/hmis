import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Opt { id: string; name: string }
interface OLine { id: string; item: string; qty: number; unitPrice: string; receivedQty: number }
interface RLine { id: string; item: string; qty: number; unitCost: string; batch: string }
interface Receipt { store: string; id: string; invoiceNo: string; invoiceDate: string; status: string; receivedBy: string; lines: RLine[] | null }
interface Order {
  id: string; storeId: string; store: string; supplier: string; status: string; createdBy: string; createdAt: string;
  lines: OLine[] | null; receipts: Receipt[] | null;
}
interface ReqItem { itemId: string; item: string; qty: number }
interface ApprovedReq { id: string; store: string; requestedBy: string; lines: ReqItem[] | null }
interface Data { stores: Opt[]; canOrder: boolean; canAccounts: boolean; receiveStoreIds: string[]; orders: Order[]; requests: ApprovedReq[]; suppliers: Opt[] }
interface Row { qty: string; batch: string; expiry: string }
interface Recv { storeId: string; invoiceNo: string; invoiceDate: string; rows: Record<string, Row> }

const OSTATUS: Record<string, string> = { sent: 'تم الإرسال للمورد', partial: 'استلام جزئي', received: 'تم استلامه بالكامل' };
const RSTATUS: Record<string, string> = { pending: 'مستنية اعتماد الحسابات', approved: 'معتمدة', rejected: 'مرفوضة' };
const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};
const today = () => new Date().toISOString().slice(0, 10);

export default function PurchaseOrders() {
  const [d, setD] = useState<Data | null>(null);
  const [supplier, setSupplier] = useState<Record<string, string>>({});
  const [price, setPrice] = useState<Record<string, string>>({});
  const [recv, setRecv] = useState<Record<string, Recv>>({});
  const [costs, setCosts] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');

  const load = () => api.get('/purchase-orders').then((r) => setD(r.data)).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, []);
  if (!d) return <p style={{ padding: 24 }}>{msg || 'جارٍ التحميل...'}</p>;

  async function makeOrder(r: ApprovedReq) {
    if (!supplier[r.id]) return setMsg('اختار المورد');
    const prices = (r.lines ?? []).map((l) => ({ itemId: l.itemId, unitPrice: Number(price[`${r.id}:${l.itemId}`]) }));
    if (prices.some((p) => !Number.isFinite(p.unitPrice) || p.unitPrice < 0 || Number.isNaN(p.unitPrice))) return setMsg('اكتب سعر لكل صنف');
    try {
      await api.post('/purchase-orders', { requestId: r.id, supplierId: supplier[r.id], prices });
      setMsg('تم عمل أمر التوريد');
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  const rv = (o: Order): Recv => recv[o.id] ?? { storeId: '', invoiceNo: '', invoiceDate: today(), rows: {} };
  const patchRecv = (o: Order, p: Partial<Recv>) => setRecv((s) => ({ ...s, [o.id]: { ...rv(o), ...p } }));
  const patchRow = (o: Order, lineId: string, p: Partial<Row>) =>
   patchRecv(o, { rows: { ...rv(o).rows, [lineId]: { qty: '', batch: '', expiry: '', ...(rv(o).rows[lineId] as Partial<{ qty: string; batch: string; expiry: string }> | undefined), ...p } } });
  async function receive(o: Order) {
    const x = rv(o);
    const lines = (o.lines ?? [])
      .map((l) => ({ orderLineId: l.id, qty: Number(x.rows[l.id]?.qty), batchNumber: x.rows[l.id]?.batch || undefined, expiryDate: x.rows[l.id]?.expiry || undefined }))
      .filter((l) => l.qty > 0);
    if (!x.storeId) return setMsg('اختار المخزن');
    if (!x.invoiceNo.trim()) return setMsg('اكتب رقم الفاتورة');
    if (!lines.length) return setMsg('اكتب كمية لصنف واحد على الأقل');
    try {
      await api.post('/purchase-orders/receipts', { orderId: o.id, storeId: x.storeId, invoiceNo: x.invoiceNo, invoiceDate: x.invoiceDate, lines });
      setMsg('تم تسجيل الاستلام، في انتظار اعتماد الحسابات');
      setRecv((s) => ({ ...s, [o.id]: { storeId: '', invoiceNo: '', invoiceDate: today(), rows: {} } }));
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  async function decide(g: Receipt, what: 'approve' | 'reject') {
    const body = what === 'approve'
      ? { costs: (g.lines ?? []).filter((l) => costs[l.id] !== undefined && costs[l.id] !== '').map((l) => ({ id: l.id, unitCost: Number(costs[l.id]) })) }
      : {};
    try {
      await api.patch(`/purchase-orders/receipts/${g.id}/${what}`, body);
      setMsg('تم');
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>أوامر التوريد والاستلام</h1>
        <Link to="/">الرئيسية</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      {d.canOrder && (
        <>
          <h3>طلبات شراء معتمدة (جاهزة لأمر توريد)</h3>
          {!d.requests.length && <p>مفيش طلبات معتمدة.</p>}
          {d.requests.map((r) => (
            <div key={r.id} style={{ border: '1px solid #ccc', borderRadius: 6, padding: 12, marginBottom: 12 }}>
              <div><b>{r.store}</b> ({r.requestedBy})</div>
              <select value={supplier[r.id] ?? ''} onChange={(e) => setSupplier((s) => ({ ...s, [r.id]: e.target.value }))}>
                <option value="">المورد</option>
                {d.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              {(r.lines ?? []).map((l) => (
                <div key={l.itemId} style={{ marginTop: 4 }}>
                  {l.item} × {l.qty}{' '}
                  <input type="number" min={0} step="0.01" placeholder="سعر الوحدة" value={price[`${r.id}:${l.itemId}`] ?? ''} onChange={(e) => setPrice((p) => ({ ...p, [`${r.id}:${l.itemId}`]: e.target.value }))} />
                </div>
              ))}
              <button style={{ marginTop: 6 }} onClick={() => makeOrder(r)}>تحويل لأمر توريد</button>
            </div>
          ))}
        </>
      )}

      <h3>أوامر التوريد</h3>
      {d.orders.map((o) => {
        const canRecv = o.status !== 'received' && o.status !== 'closed' && d.stores.length > 0;
        const x = rv(o);
        return (
          <div key={o.id} style={{ border: '1px solid #ccc', borderRadius: 6, padding: 12, marginBottom: 12 }}>
            <div><b>{o.supplier}</b> ← {o.store} — {new Date(o.createdAt).toLocaleDateString('ar-EG')} — <b>{o.status === 'closed' ? 'مقفول' : OSTATUS[o.status] ?? o.status}</b></div>
            {d.canOrder && (o.status === 'sent' || o.status === 'partial') && (
              <button onClick={async () => {
                try { await api.patch(`/purchase-orders/${o.id}/close`); location.reload(); }
                catch { alert('تعذر إغلاق الأمر'); }
              }}>إغلاق الأمر</button>
            )}
            <table style={{ width: '100%', textAlign: 'right', marginTop: 6 }}>
              <thead><tr><th>الصنف</th><th>المطلوب</th><th>السعر</th><th>المستلم</th>{canRecv && <><th>استلم الآن</th><th>الصلاحية</th></>}</tr></thead>
              <tbody>
                {(o.lines ?? []).map((l) => (
                  <tr key={l.id}>
                    <td>{l.item}</td><td>{l.qty}</td><td>{l.unitPrice}</td><td>{l.receivedQty}</td>
                    {canRecv && (
                      <>
                        <td>{l.qty > l.receivedQty && <input type="number" min={0} max={l.qty - l.receivedQty} style={{ width: 70 }} value={x.rows[l.id]?.qty ?? ''} onChange={(e) => patchRow(o, l.id, { qty: e.target.value })} />}</td>
                        <td><input type="date" value={x.rows[l.id]?.expiry ?? ''} onChange={(e) => patchRow(o, l.id, { expiry: e.target.value })} /></td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {canRecv && (
              <div style={{ marginTop: 6 }}>
                <select value={x.storeId} onChange={(e) => patchRecv(o, { storeId: e.target.value })}>
                  <option value="">المخزن *</option>
                  {d.stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>{' '}
                <input placeholder="رقم فاتورة المورد" value={x.invoiceNo} onChange={(e) => patchRecv(o, { invoiceNo: e.target.value })} />{' '}
                <input type="date" value={x.invoiceDate} onChange={(e) => patchRecv(o, { invoiceDate: e.target.value })} />{' '}
                <button onClick={() => receive(o)}>تسجيل الاستلام</button>
              </div>
            )}
            {(o.receipts ?? []).map((g) => (
              <div key={g.id} style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed #ccc' }}>
                فاتورة <b>{g.invoiceNo}</b> ({g.invoiceDate}) — {g.store} — {g.receivedBy} — <b>{RSTATUS[g.status] ?? g.status}</b>
                {(g.lines ?? []).map((l) => (
                  <div key={l.id}>
                    {l.item} × {l.qty}{l.batch ? ` (دفعة ${l.batch})` : ''} — التكلفة:{' '}
                    {d.canAccounts && g.status === 'pending'
                      ? <input type="number" min={0} step="0.01" style={{ width: 90 }} value={costs[l.id] ?? l.unitCost} onChange={(e) => setCosts((c) => ({ ...c, [l.id]: e.target.value }))} />
                      : l.unitCost}
                  </div>
                ))}
                {d.canAccounts && g.status === 'pending' && (
                  <div style={{ marginTop: 4 }}>
                    <button onClick={() => decide(g, 'approve')}>اعتماد</button>{' '}
                    <button onClick={() => decide(g, 'reject')}>رفض</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
