import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Opt { id: string; name: string }
interface Options { stores: Opt[]; items: Opt[]; suppliers: Opt[]; departments: Opt[]; returnStoreIds: string[]; receiveStoreIds: string[] }
interface Ret {
  id: string; kind: string; storeId: string; toStoreId: string | null; store: string; toStore: string | null;
  department: string | null; supplier: string | null; reason: string; status: string; createdBy: string; createdAt: string;
  lines: { item: string; qty: number; batch: string }[] | null;
}
interface Line { itemId: string; qty: number; batch: string; expiry: string }
type Kind = 'supplier' | 'department' | 'store';

const KIND: Record<string, string> = { supplier: 'مرتجع لمورد', department: 'مرتجع من إدارة', store: 'مرتجع بين مخازن' };
const STATUS: Record<string, string> = { done: 'تم', sent: 'في الطريق', received: 'تم الاستلام', rejected: 'مرفوض (رجع للمرسل)' };
const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function Returns() {
  const [o, setO] = useState<Options | null>(null);
  const [list, setList] = useState<Ret[]>([]);
  const [kind, setKind] = useState<Kind>('supplier');
  const [storeId, setStoreId] = useState('');
  const [toStoreId, setToStoreId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [deptId, setDeptId] = useState('');
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState<Line[]>([{ itemId: '', qty: 1, batch: '', expiry: '' }]);
  const [msg, setMsg] = useState('');

  const loadList = () => api.get('/returns').then((r) => setList(r.data)).catch((e) => setMsg(errMsg(e)));
  useEffect(() => {
    api.get('/returns/options').then((r) => {
      setO(r.data);
      const mine = r.data.stores.filter((s: Opt) => r.data.returnStoreIds.includes(s.id));
      if (mine.length) setStoreId(mine[0].id);
    }).catch((e) => setMsg(errMsg(e)));
    loadList();
  }, []);

  const setLine = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...p } : l)));
  if (!o) return <p style={{ padding: 24 }}>{msg || 'جارٍ التحميل...'}</p>;
  const myStores = o.stores.filter((s) => o.returnStoreIds.includes(s.id));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = lines.filter((l) => l.itemId && l.qty > 0);
    if (!storeId) return setMsg('اختار المخزن');
    if (!ok.length) return setMsg('ضيف صنف واحد على الأقل');
    try {
      await api.post('/returns', {
        kind, storeId, reason,
        ...(kind === 'supplier' ? { supplierId } : kind === 'department' ? { departmentId: deptId } : { toStoreId }),
        lines: ok.map((l) => ({ itemId: l.itemId, qty: l.qty, batchNumber: l.batch || undefined, expiryDate: l.expiry || undefined })),
      });
      setMsg('تم تسجيل الارتجاع');
      setLines([{ itemId: '', qty: 1, batch: '', expiry: '' }]);
      setReason('');
      loadList();
    } catch (err) { setMsg(errMsg(err)); }
  }

  async function decide(id: string, what: 'receive' | 'reject') {
    try {
      await api.patch(`/returns/${id}/${what}`);
      setMsg('تم');
      loadList();
    } catch (err) { setMsg(errMsg(err)); }
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>الارتجاع</h1>
        <Link to="/stock">القايمة</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      {myStores.length ? (
        <form onSubmit={submit}>
          <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            <option value="supplier">مرتجع لمورد</option>
            <option value="department">مرتجع من إدارة لمخزن</option>
            <option value="store">مرتجع من مخزن لمخزن</option>
          </select>{' '}
          {kind === 'department' ? 'المخزن المستلم:' : 'من مخزن:'}{' '}
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            {myStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>{' '}
          {kind === 'supplier' && (
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">المورد</option>
              {o.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          {kind === 'department' && (
            <select value={deptId} onChange={(e) => setDeptId(e.target.value)}>
              <option value="">الإدارة</option>
              {o.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          )}
          {kind === 'store' && (
            <select value={toStoreId} onChange={(e) => setToStoreId(e.target.value)}>
              <option value="">المخزن المستلم</option>
              {o.stores.filter((s) => s.id !== storeId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}{' '}
          <input placeholder="السبب (إجباري)" value={reason} onChange={(e) => setReason(e.target.value)} required />
          {lines.map((l, i) => (
            <div key={i} style={{ marginTop: 6 }}>
              <select value={l.itemId} onChange={(e) => setLine(i, { itemId: e.target.value })}>
                <option value="">الصنف</option>
                {o.items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
              </select>{' '}
              <input type="number" min={1} value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} />{' '}
              <input placeholder="الدفعة (اختياري)" style={{ width: 110 }} value={l.batch} onChange={(e) => setLine(i, { batch: e.target.value })} />
              {kind === 'department' && <> <input type="date" value={l.expiry} onChange={(e) => setLine(i, { expiry: e.target.value })} /></>}
              {lines.length > 1 && <button type="button" onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))}>حذف</button>}
            </div>
          ))}
          <button type="button" style={{ marginTop: 6 }} onClick={() => setLines((ls) => [...ls, { itemId: '', qty: 1, batch: '', expiry: '' }])}>+ صنف</button>{' '}
          <button style={{ marginTop: 6 }}>تسجيل الارتجاع</button>
        </form>
      ) : <p>مفيش مخزن متحدد ليك بصلاحية "ارتجاع". كلّم الأدمن.</p>}

      <h3>السجل</h3>
      {list.map((r) => (
        <div key={r.id} style={{ border: '1px solid #ccc', borderRadius: 6, padding: 12, marginBottom: 12 }}>
          <div>
            <b>{KIND[r.kind]}</b> — {r.store}{r.toStore ? ` ← ${r.toStore}` : ''}{r.supplier ? ` ← ${r.supplier}` : ''}{r.department ? ` (من ${r.department})` : ''}
            {' '}— {new Date(r.createdAt).toLocaleDateString('ar-EG')} — {r.createdBy} — <b>{STATUS[r.status] ?? r.status}</b>
          </div>
          <div>السبب: {r.reason}</div>
          <div>{(r.lines ?? []).map((l) => `${l.item} × ${l.qty}${l.batch ? ` (دفعة ${l.batch})` : ''}`).join('، ')}</div>
          {r.status === 'sent' && r.toStoreId && o.receiveStoreIds.includes(r.toStoreId) && (
            <div style={{ marginTop: 6 }}>
              <button onClick={() => decide(r.id, 'receive')}>تأكيد الاستلام</button>{' '}
              <button onClick={() => decide(r.id, 'reject')}>رفض</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}