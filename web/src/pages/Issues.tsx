import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Opt { id: string; name: string }
interface Options {
  stores: Opt[]; items: Opt[]; departments: Opt[];
  requestStoreIds: string[]; receiveStoreIds: string[]; myDepartment: Opt | null;
}
interface Shipment { id: string; status: string; createdAt: string; lines: { item: string; qty: number }[] | null }
interface Req {
  id: string; storeId: string; toStoreId: string | null; store: string; toStore: string | null; department: string | null;
  status: string; requestedBy: string; createdAt: string;
  lines: { id: string; item: string; qty: number; issuedQty: number }[] | null;
  shipments: Shipment[] | null;
}
interface Line { itemId: string; qty: number }

const STATUS: Record<string, string> = { pending: 'في الانتظار', rejected: 'مرفوض', partial: 'صرف جزئي', issued: 'تم الصرف' };
const SHIP: Record<string, string> = { sent: 'في الطريق', received: 'تم الاستلام', rejected: 'مرفوضة (رجعت)' };
const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function Issues() {
  const [o, setO] = useState<Options | null>(null);
  const [reqs, setReqs] = useState<Req[]>([]);
  const [kind, setKind] = useState<'store' | 'dept'>('store');
  const [toStoreId, setToStoreId] = useState('');
  const [deptId, setDeptId] = useState('');
  const [fromStoreId, setFromStoreId] = useState('');
  const [lines, setLines] = useState<Line[]>([{ itemId: '', qty: 1 }]);
  const [msg, setMsg] = useState('');

  const loadReqs = () => api.get('/issues/requests').then((r) => setReqs(r.data)).catch((e) => setMsg(errMsg(e)));

  useEffect(() => {
    api.get('/issues/options').then((r) => {
      const d: Options = r.data;
      setO(d);
      if (d.requestStoreIds.length) setToStoreId(d.requestStoreIds[0]);
      else if (d.departments.length) setKind('dept');
      if (d.myDepartment) setDeptId(d.myDepartment.id);
      else if (d.departments.length) setDeptId(d.departments[0].id);
    }).catch((e) => setMsg(errMsg(e)));
    loadReqs();
  }, []);

  const setLine = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...p } : l)));
  if (!o) return <p style={{ padding: 24 }}>{msg || 'جارٍ التحميل...'}</p>;

  const myStores = o.stores.filter((s) => o.requestStoreIds.includes(s.id));
  const canStore = myStores.length > 0;
  const canDept = o.departments.length > 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = lines.filter((l) => l.itemId && l.qty > 0);
    if (!fromStoreId) return setMsg('اختار المخزن المطلوب منه');
    if (!ok.length) return setMsg('ضيف صنف واحد على الأقل');
    try {
      await api.post('/issues/requests', {
        storeId: fromStoreId, lines: ok,
        ...(kind === 'store' ? { toStoreId } : { departmentId: deptId }),
      });
      setMsg('تم إرسال الطلب');
      setLines([{ itemId: '', qty: 1 }]);
      loadReqs();
    } catch (err) { setMsg(errMsg(err)); }
  }

  async function ship(id: string, what: 'receive' | 'reject') {
    try {
      await api.patch(`/issues/shipments/${id}/${what}`);
      setMsg('تم');
      loadReqs();
    } catch (err) { setMsg(errMsg(err)); }
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>طلب صرف (من مخزن أو إدارة)</h1>
        <Link to="/stock">القايمة</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      {(canStore || canDept) ? (
        <>
          <h3>طلب جديد</h3>
          <form onSubmit={submit}>
            {canStore && canDept && (
              <>
                <label><input type="radio" checked={kind === 'store'} onChange={() => setKind('store')} /> لمخزني</label>{' '}
                <label><input type="radio" checked={kind === 'dept'} onChange={() => setKind('dept')} /> لإدارتي</label>{' '}
              </>
            )}
            {kind === 'store' && canStore && (
              <select value={toStoreId} onChange={(e) => setToStoreId(e.target.value)}>
                {myStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            )}
            {kind === 'dept' && canDept && (
              <select value={deptId} onChange={(e) => setDeptId(e.target.value)}>
                {o.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            )}
            {' '}من مخزن:{' '}
            <select value={fromStoreId} onChange={(e) => setFromStoreId(e.target.value)}>
              <option value="">اختار</option>
              {o.stores.filter((s) => kind !== 'store' || s.id !== toStoreId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            {lines.map((l, i) => (
              <div key={i} style={{ marginTop: 6 }}>
                <select value={l.itemId} onChange={(e) => setLine(i, { itemId: e.target.value })}>
                  <option value="">الصنف</option>
                  {o.items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                </select>
                <input type="number" min={1} value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} />
                {lines.length > 1 && <button type="button" onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))}>حذف</button>}
              </div>
            ))}
            <button type="button" style={{ marginTop: 6 }} onClick={() => setLines((ls) => [...ls, { itemId: '', qty: 1 }])}>+ صنف</button>{' '}
            <button style={{ marginTop: 6 }}>إرسال الطلب</button>
          </form>
        </>
      ) : <p>مفيش مخزن أو إدارة متحددة ليك لعمل طلب. كلّم الأدمن.</p>}

      <h3>طلباتي وحالتها</h3>
      {reqs.map((r) => (
        <div key={r.id} style={{ border: '1px solid #ccc', borderRadius: 6, padding: 12, marginBottom: 12 }}>
          <div>
            <b>{r.toStore ?? r.department}</b> ({r.requestedBy}) ← من <b>{r.store}</b> — {new Date(r.createdAt).toLocaleDateString('ar-EG')} — <b>{STATUS[r.status] ?? r.status}</b>
          </div>
          <div>{(r.lines ?? []).map((l) => `${l.item} ${l.issuedQty}/${l.qty}`).join('، ')}</div>
          {(r.shipments ?? []).map((s) => (
            <div key={s.id} style={{ marginTop: 6, paddingTop: 6, borderTop: '1px dashed #ccc' }}>
              شحنة {new Date(s.createdAt).toLocaleDateString('ar-EG')}: {(s.lines ?? []).map((l) => `${l.item} × ${l.qty}`).join('، ')} — <b>{SHIP[s.status] ?? s.status}</b>{' '}
              {s.status === 'sent' && r.toStoreId && o.receiveStoreIds.includes(r.toStoreId) && (
                <>
                  <button onClick={() => ship(s.id, 'receive')}>تأكيد الاستلام</button>{' '}
                  <button onClick={() => ship(s.id, 'reject')}>رفض</button>
                </>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}