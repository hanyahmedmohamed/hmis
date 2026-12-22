import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Opt { id: string; name: string }
interface Options { stores: Opt[]; items: Opt[]; countStoreIds: string[]; approveStoreIds: string[] }
interface Adj {
  id: string; storeId: string; store: string; kind: string; reason: string; status: string; createdBy: string; createdAt: string;
  lines: { item: string; qty: number; batch: string }[] | null;
}
interface TLine { id: string; item: string; batch: string; expiry: string | null; systemQty: number; countedQty: number | null }
interface Take { id: string; storeId: string; store: string; status: string; createdBy: string; createdAt: string; lines: TLine[] | null }
interface Line { itemId: string; qty: number; batch: string; expiry: string }

const KIND: Record<string, string> = { damage: 'تالف', expired: 'منتهي الصلاحية', lost: 'فاقد', surplus: 'زيادة' };
const ASTATUS: Record<string, string> = { pending: 'مستنية اعتماد', approved: 'معتمدة', rejected: 'مرفوضة' };
const TSTATUS: Record<string, string> = { open: 'مفتوح للعد', submitted: 'مستني اعتماد', approved: 'معتمد' };
const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function Adjustments() {
  const [tab, setTab] = useState<'adj' | 'count'>('adj');
  const [o, setO] = useState<Options | null>(null);
  const [adjs, setAdjs] = useState<Adj[]>([]);
  const [takes, setTakes] = useState<Take[]>([]);
  const [storeId, setStoreId] = useState('');
  const [kind, setKind] = useState('damage');
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState<Line[]>([{ itemId: '', qty: 1, batch: '', expiry: '' }]);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');

  const loadAll = () => {
    api.get('/adjustments').then((r) => setAdjs(r.data)).catch((e) => setMsg(errMsg(e)));
    api.get('/adjustments/stocktakes/all').then((r) => { setTakes(r.data); setCounts({}); }).catch((e) => setMsg(errMsg(e)));
  };
  useEffect(() => {
    api.get('/adjustments/options').then((r) => {
      setO(r.data);
      const mine = r.data.stores.filter((s: Opt) => r.data.countStoreIds.includes(s.id));
      if (mine.length) setStoreId(mine[0].id);
    }).catch((e) => setMsg(errMsg(e)));
    loadAll();
  }, []);

  const setLine = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...p } : l)));
  if (!o) return <p style={{ padding: 24 }}>{msg || 'جارٍ التحميل...'}</p>;
  const myStores = o.stores.filter((s) => o.countStoreIds.includes(s.id));

  async function run(fn: () => Promise<unknown>, ok: string) {
    try { await fn(); setMsg(ok); loadAll(); } catch (err) { setMsg(errMsg(err)); }
  }

  function submitAdj(e: FormEvent) {
    e.preventDefault();
    const ok = lines.filter((l) => l.itemId && l.qty > 0);
    if (!storeId) return setMsg('اختار المخزن');
    if (!ok.length) return setMsg('ضيف صنف واحد على الأقل');
    run(async () => {
      await api.post('/adjustments', { storeId, kind, reason, lines: ok.map((l) => ({ itemId: l.itemId, qty: l.qty, batchNumber: l.batch || undefined, expiryDate: l.expiry || undefined })) });
      setLines([{ itemId: '', qty: 1, batch: '', expiry: '' }]); setReason('');
    }, 'تم تسجيل التسوية، في انتظار الاعتماد');
  }

  function saveCounts(t: Take) {
    const body = (t.lines ?? []).filter((l) => counts[l.id] !== undefined && counts[l.id] !== '').map((l) => ({ id: l.id, countedQty: Number(counts[l.id]) }));
    if (!body.length) return setMsg('اكتب كمية لسطر واحد على الأقل');
    run(() => api.put(`/adjustments/stocktakes/${t.id}/counts`, { lines: body }), 'تم حفظ العد');
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>التسويات والجرد</h1>
        <Link to="/stock">القايمة</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>
      <button onClick={() => setTab('adj')} style={{ fontWeight: tab === 'adj' ? 'bold' : 'normal' }}>التسويات</button>{' '}
      <button onClick={() => setTab('count')} style={{ fontWeight: tab === 'count' ? 'bold' : 'normal' }}>الجرد</button>

      {tab === 'adj' && (
        <>
          <h3>تسوية جديدة</h3>
          {myStores.length ? (
            <form onSubmit={submitAdj}>
              <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>{myStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>{' '}
              <select value={kind} onChange={(e) => setKind(e.target.value)}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>{' '}
              <input placeholder="السبب (إجباري)" value={reason} onChange={(e) => setReason(e.target.value)} required />
              {lines.map((l, i) => (
                <div key={i} style={{ marginTop: 6 }}>
                  <select value={l.itemId} onChange={(e) => setLine(i, { itemId: e.target.value })}>
                    <option value="">الصنف</option>{o.items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                  </select>{' '}
                  <input type="number" min={1} value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} />{' '}
                  <input placeholder={kind === 'surplus' ? 'الدفعة' : 'الدفعة (اختياري)'} style={{ width: 110 }} value={l.batch} onChange={(e) => setLine(i, { batch: e.target.value })} />
                  {kind === 'surplus' && <> <input type="date" value={l.expiry} onChange={(e) => setLine(i, { expiry: e.target.value })} /></>}
                  {lines.length > 1 && <button type="button" onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))}>حذف</button>}
                </div>
              ))}
              <button type="button" style={{ marginTop: 6 }} onClick={() => setLines((ls) => [...ls, { itemId: '', qty: 1, batch: '', expiry: '' }])}>+ صنف</button>{' '}
              <button style={{ marginTop: 6 }}>تسجيل</button>
            </form>
          ) : <p>مفيش مخزن متحدد ليك بصلاحية "جرد". كلّم الأدمن.</p>}

          <h3>السجل</h3>
          {adjs.map((a) => (
            <div key={a.id} style={{ border: '1px solid #ccc', borderRadius: 6, padding: 12, marginBottom: 12 }}>
              <div><b>{KIND[a.kind]}</b> — {a.store} — {new Date(a.createdAt).toLocaleDateString('ar-EG')} — {a.createdBy} — <b>{ASTATUS[a.status] ?? a.status}</b></div>
              <div>السبب: {a.reason}</div>
              <div>{(a.lines ?? []).map((l) => `${l.item} × ${l.qty}${l.batch ? ` (دفعة ${l.batch})` : ''}`).join('، ')}</div>
              {a.status === 'pending' && o.approveStoreIds.includes(a.storeId) && (
                <div style={{ marginTop: 6 }}>
                  <button onClick={() => run(() => api.patch(`/adjustments/${a.id}/approve`), 'تم الاعتماد')}>اعتماد</button>{' '}
                  <button onClick={() => run(() => api.patch(`/adjustments/${a.id}/reject`), 'تم الرفض')}>رفض</button>
                </div>
              )}
            </div>
          ))}
        </>
      )}

      {tab === 'count' && (
        <>
          <h3>بدء جرد جديد</h3>
          {myStores.length ? (
            <div>
              <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>{myStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>{' '}
              <button onClick={() => run(() => api.post('/adjustments/stocktakes', { storeId }), 'تم بدء الجرد')}>ابدأ الجرد</button>
            </div>
          ) : <p>مفيش مخزن متحدد ليك بصلاحية "جرد". كلّم الأدمن.</p>}

          <h3>عمليات الجرد</h3>
          {takes.map((t) => {
            const canCount = t.status === 'open' && o.countStoreIds.includes(t.storeId);
            const canApprove = t.status === 'submitted' && o.approveStoreIds.includes(t.storeId);
            return (
              <div key={t.id} style={{ border: '1px solid #ccc', borderRadius: 6, padding: 12, marginBottom: 12 }}>
                <div><b>{t.store}</b> — {new Date(t.createdAt).toLocaleDateString('ar-EG')} — {t.createdBy} — <b>{TSTATUS[t.status] ?? t.status}</b></div>
                <table style={{ width: '100%', textAlign: 'right', marginTop: 6 }}>
                  <thead><tr><th>الصنف</th><th>الدفعة</th><th>الصلاحية</th><th>رصيد النظام</th><th>العد الفعلي</th><th>الفرق</th></tr></thead>
                  <tbody>
                    {(t.lines ?? []).map((l) => {
                      const shown = canCount ? (counts[l.id] ?? (l.countedQty ?? '')) : (l.countedQty ?? '');
                      const diff = shown === '' ? null : Number(shown) - l.systemQty;
                      return (
                        <tr key={l.id}>
                          <td>{l.item}</td><td>{l.batch}</td><td>{l.expiry ?? ''}</td><td>{l.systemQty}</td>
                          <td>{canCount ? <input type="number" min={0} style={{ width: 80 }} value={shown} onChange={(e) => setCounts((c) => ({ ...c, [l.id]: e.target.value }))} /> : l.countedQty}</td>
                          <td style={{ color: diff ? (diff < 0 ? '#dc2626' : '#16a34a') : undefined }}>{diff ?? ''}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {canCount && (
                  <div style={{ marginTop: 6 }}>
                    <button onClick={() => saveCounts(t)}>حفظ العد</button>{' '}
                    <button onClick={() => run(() => api.patch(`/adjustments/stocktakes/${t.id}/submit`), 'تم الإرسال للاعتماد')}>إرسال للاعتماد</button>
                  </div>
                )}
                {canApprove && (
                  <div style={{ marginTop: 6 }}>
                    <button onClick={() => run(() => api.patch(`/adjustments/stocktakes/${t.id}/approve`), 'تم اعتماد الجرد وتسوية الفروق')}>اعتماد وتسوية الفروق</button>{' '}
                    <button onClick={() => run(() => api.patch(`/adjustments/stocktakes/${t.id}/reject`), 'رجع لإعادة العد')}>رفض (إعادة عد)</button>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}