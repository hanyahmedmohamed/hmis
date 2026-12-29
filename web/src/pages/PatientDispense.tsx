import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Store { id: string; name: string; kind?: string }
interface Opt { id: string; name: string }
interface Visit { id: string; type: string; complaint: string; fullName: string; mrn: string }
interface Adm { id: string; fullName: string; mrn: string; ward: string; bed: string }
interface Order {
  id: string; kind: string; status: string; note: string | null; createdBy: string; createdAt: string;
  fullName: string; mrn: string; complaint: string | null; ward: string | null; bed: string | null;
  lines: { id: string; itemId: string; item: string; qty: number; dispensedQty: number; instructions: string | null }[] | null;
}
interface Line { itemId: string; qty: number; instructions: string }

const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

/* ---------- ستايلات ---------- */
const card: CSSProperties = { background: 'white', borderRadius: 14, padding: 18, boxShadow: '0 1px 3px rgba(15,23,42,.08)' };
const input: CSSProperties = { padding: '9px 12px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 14, background: 'white', fontFamily: 'inherit' };
const btnPrimary: CSSProperties = { padding: '9px 18px', border: 'none', borderRadius: 8, background: '#2563eb', color: 'white', fontWeight: 600, cursor: 'pointer', fontSize: 14 };
const btnGreen: CSSProperties = { ...btnPrimary, background: '#16a34a' };
const btnGhost: CSSProperties = { padding: '8px 14px', border: '1px solid #cbd5e1', borderRadius: 8, background: 'white', color: '#334155', cursor: 'pointer', fontSize: 13 };
const th: CSSProperties = { padding: '8px 10px', fontSize: 12, color: '#64748b', textAlign: 'right', fontWeight: 700 };
const td: CSSProperties = { padding: '10px', borderTop: '1px solid #e2e8f0', fontSize: 14 };

function Badge({ text, bg, fg }: { text: string; bg: string; fg: string }) {
  return (
    <span style={{ background: bg, color: fg, padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>
      {text}
    </span>
  );
}

export default function PatientDispense() {
  const [stores, setStores] = useState<Store[]>([]);
  const [items, setItems] = useState<Opt[]>([]);
  const [balances, setBalances] = useState<{ storeId: string; itemId: string; qty: number }[]>([]);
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
  const [showDirect, setShowDirect] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () =>
    api.get('/patient-orders', { params: { open: 1, ...(kind ? { kind } : {}) } })
      .then((r) => { setOrders(r.data); setQtys({}); }).catch((e) => setMsg(errMsg(e)));

  const loadOptions = () =>
    api.get('/patient-orders/options').then((r) => {
      const mine = (r.data.stores as Store[]).filter((s) => (r.data.issueStoreIds as string[]).includes(s.id));
      setStores(mine);
      setItems(r.data.items); setBalances(r.data.balances); setVisits(r.data.visits); setAdms(r.data.admissions);
      setStoreId((cur) => cur || mine[0]?.id || '');
    }).catch((e) => setMsg(errMsg(e)));

  useEffect(() => { loadOptions(); }, []);
  useEffect(() => { load(); }, [kind]);
  const available = (itemId: string, store = storeId) => balances.find((b) => b.storeId === store && b.itemId === itemId)?.qty ?? 0;
  const elsewhere = (itemId: string) => stores.filter((s) => s.id !== storeId && available(itemId, s.id) > 0)
    .map((s) => `${s.name}: ${available(itemId, s.id)}`).join('، ');

  useEffect(() => {
    // رسايل الخطأ بتفضل ظاهرة لحد العملية اللي بعدها
    if (!msg.startsWith('تم')) return;
    const t = setTimeout(() => setMsg(''), 4000);
    return () => clearTimeout(t);
  }, [msg]);

  const setLine = (i: number, p: Partial<Line>) => setDLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...p } : l)));

  async function dispense(ord: Order, all: boolean) {
    const ls = (ord.lines ?? [])
      .map((l) => ({ lineId: l.id, qty: all ? l.qty - l.dispensedQty : Number(qtys[l.id] ?? 0) }))
      .filter((x) => x.qty > 0);
    if (!ls.length) return setMsg('اكتب الكمية اللي هتصرفها');
    try {
      await api.post(`/patient-orders/${ord.id}/dispense`, { storeId, lines: ls });
      setMsg('تم الصرف');
      load(); loadOptions();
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

  const isOk = msg.startsWith('تم');

  return (
    <div dir="rtl" style={{ minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 18 }}>صرف للمرضى</strong>
        <span style={{ display: 'flex', gap: 16 }}>
          <Link to="/stock" style={{ color: 'white' }}>القايمة</Link>
          <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
        </span>
      </header>

      <main style={{ maxWidth: 1100, margin: '0 auto', padding: 24, display: 'grid', gap: 16 }}>
        {msg && (
          <div style={{ padding: '10px 16px', borderRadius: 10, fontWeight: 600, background: isOk ? '#dcfce7' : '#fee2e2', color: isOk ? '#15803d' : '#b91c1c' }}>
            {msg}
          </div>
        )}

        {/* توضيح الفرق بين الشاشتين */}
        <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 12, padding: '12px 16px', color: '#1e3a8a', fontSize: 14, lineHeight: 1.8 }}>
          <strong>الشاشة دي:</strong> صرف أوردرات الأدوية والمستلزمات اللي بتتبعت من زيارات المرضى والأقسام.
          <br />
          <strong>شاشة الصيدلية:</strong> إدارة الأدوية والدفعات والمخزون والتنبيهات. <Link to="/pharmacy" style={{ color: '#1d4ed8', fontWeight: 700 }}>افتح الصيدلية ←</Link>
        </div>

        {/* اختيار المخزن */}
        <div style={{ ...card, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          {stores.length ? (
            <>
              <strong>الصرف من:</strong>
              <select value={storeId} onChange={(e) => setStoreId(e.target.value)} style={{ ...input, minWidth: 240 }}>
                {stores.map((s) => <option key={s.id} value={s.id}>{s.kind === 'pharmacy' ? '💊 ' : ''}{s.name}</option>)}
              </select>
            </>
          ) : (
            <span style={{ color: '#b91c1c', fontWeight: 600 }}>
              مفيش مخزن أو صيدلية متحددة ليك بصلاحية "صرف". كلّم الأدمن.
            </span>
          )}
        </div>

        {/* الأوردرات المستنية */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 17 }}>أوردرات مستنية الصرف</strong>
          <span style={{ background: '#fef3c7', color: '#a16207', borderRadius: 999, padding: '2px 12px', fontWeight: 800 }}>{orders.length}</span>
          <div style={{ display: 'inline-flex', background: 'white', borderRadius: 10, padding: 3, marginRight: 8, boxShadow: '0 1px 2px rgba(15,23,42,.08)' }}>
            {[['', 'الكل'], ['outpatient', 'خارجي'], ['inpatient', 'داخلي']].map(([val, text]) => (
              <button
                key={val}
                type="button"
                onClick={() => setKind(val)}
                style={{
                  padding: '6px 18px', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 700, fontSize: 13,
                  background: kind === val ? '#2563eb' : 'transparent', color: kind === val ? 'white' : '#475569',
                }}
              >{text}</button>
            ))}
          </div>
          <button onClick={() => { setMsg(''); load(); loadOptions(); }} style={btnGhost}>تحديث</button>
        </div>

        <div style={{ display: 'grid', gap: 12 }}>
          {orders.length === 0 && (
            <div style={{ ...card, textAlign: 'center', color: '#64748b', padding: 40 }}>مفيش أوردرات مستنية صرف.</div>
          )}

          {orders.map((ord) => {
            const inpatient = ord.kind === 'inpatient';
            return (
              <div key={ord.id} style={{ ...card, borderRight: `6px solid ${inpatient ? '#7c3aed' : '#2563eb'}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 16 }}>
                      {ord.fullName} <span style={{ color: '#64748b', fontWeight: 400, fontSize: 13 }}>#{ord.mrn}</span>
                    </div>
                    <div style={{ color: '#475569', marginTop: 4, fontSize: 14 }}>
                      {ord.ward ? `${ord.ward} / سرير ${ord.bed}` : ord.complaint ?? ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Badge text={inpatient ? 'داخلي' : 'خارجي'} bg={inpatient ? '#ede9fe' : '#dbeafe'} fg={inpatient ? '#6d28d9' : '#1d4ed8'} />
                    {ord.status === 'partial' && <Badge text="صرف جزئي" bg="#ffedd5" fg="#c2410c" />}
                    <span style={{ color: '#64748b', fontSize: 12 }}>
                      {new Date(ord.createdAt).toLocaleDateString('ar-EG')} — {ord.createdBy}
                    </span>
                  </div>
                </div>

                {ord.note && (
                  <div style={{ marginTop: 10, background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '6px 12px', fontSize: 13 }}>
                    ملاحظات: {ord.note}
                  </div>
                )}

                <div style={{ overflowX: 'auto', marginTop: 10 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'right' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc' }}>
                        <th style={th}>الصنف</th><th style={th}>المطلوب</th><th style={th}>المصروف</th><th style={th}>المتبقي</th><th style={th}>المتاح في المخزن</th><th style={th}>تعليمات</th><th style={th}>اصرف الآن</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(ord.lines ?? []).map((l) => {
                        const left = l.qty - l.dispensedQty;
                        return (
                          <tr key={l.id}>
                            <td style={{ ...td, fontWeight: 600 }}>{l.item}</td>
                            <td style={td}>{l.qty}</td>
                            <td style={td}>{l.dispensedQty}</td>
                            <td style={{ ...td, fontWeight: 700, color: left > 0 ? '#c2410c' : '#15803d' }}>{left > 0 ? left : 'تم'}</td>
                            <td style={{ ...td, fontWeight: 700, color: available(l.itemId) >= left ? '#15803d' : '#b91c1c' }}>
                              {available(l.itemId)}
                              {left > 0 && available(l.itemId) < left && elsewhere(l.itemId) && <div style={{ fontSize: 12, color: '#64748b' }}>{elsewhere(l.itemId)}</div>}
                            </td>
                            <td style={{ ...td, color: '#475569' }}>{l.instructions}</td>
                            <td style={td}>
                              {left > 0 && (
                                <input
                                  type="number" min={0} max={left}
                                  style={{ ...input, width: 80, padding: '6px 8px' }}
                                  value={qtys[l.id] ?? ''}
                                  onChange={(e) => setQtys((q) => ({ ...q, [l.id]: e.target.value }))}
                                />
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {stores.length > 0 && (
                  <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button onClick={() => dispense(ord, true)} style={btnGreen}>صرف كل المتبقي</button>
                    <button onClick={() => dispense(ord, false)} style={btnGhost}>صرف الكميات المكتوبة</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* صرف مباشر */}
        {stores.length > 0 && (
          <div style={card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong style={{ fontSize: 16 }}>صرف مباشر (من غير أوردر)</strong>
                <div style={{ color: '#64748b', fontSize: 13, marginTop: 2 }}>للحالات اللي بتتصرف فيها الأصناف على طول من غير أوردر قبلها.</div>
              </div>
              <button type="button" onClick={() => setShowDirect((s) => !s)} style={btnGhost}>{showDirect ? 'إخفاء' : 'فتح'}</button>
            </div>

            {showDirect && (
              <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <select value={dKind} onChange={(e) => { setDKind(e.target.value as 'outpatient' | 'inpatient'); setDRef(''); }} style={input}>
                    <option value="outpatient">خارجي</option>
                    <option value="inpatient">داخلي</option>
                  </select>
                  <select value={dRef} onChange={(e) => setDRef(e.target.value)} style={{ ...input, minWidth: 280 }}>
                    <option value="">اختار المريض</option>
                    {dKind === 'outpatient'
                      ? visits.map((v) => <option key={v.id} value={v.id}>{v.mrn} - {v.fullName} ({v.type === 'emergency' ? 'طوارئ' : 'عيادة'}: {v.complaint})</option>)
                      : adms.map((a) => <option key={a.id} value={a.id}>{a.mrn} - {a.fullName} ({a.ward} / سرير {a.bed})</option>)}
                  </select>
                  <input placeholder="ملاحظات" value={dNote} onChange={(e) => setDNote(e.target.value)} style={{ ...input, minWidth: 200 }} />
                </div>

                {dLines.map((l, i) => (
                  <div key={i} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <select value={l.itemId} onChange={(e) => setLine(i, { itemId: e.target.value })} style={{ ...input, minWidth: 240 }}>
                      <option value="">الصنف (دواء أو مستلزم)</option>
                      {items.map((it) => <option key={it.id} value={it.id}>{it.name} (المتاح: {available(it.id)})</option>)}
                    </select>
                    <input type="number" min={1} value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} style={{ ...input, width: 90 }} />
                    <input placeholder="تعليمات" value={l.instructions} onChange={(e) => setLine(i, { instructions: e.target.value })} style={{ ...input, minWidth: 200 }} />
                    {dLines.length > 1 && (
                      <button type="button" onClick={() => setDLines((ls) => ls.filter((_, idx) => idx !== i))} style={{ ...btnGhost, color: '#dc2626', borderColor: '#fca5a5' }}>حذف</button>
                    )}
                  </div>
                ))}

                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" onClick={() => setDLines((ls) => [...ls, { itemId: '', qty: 1, instructions: '' }])} style={btnGhost}>+ صنف</button>
                  <button type="button" onClick={direct} style={btnPrimary}>اصرف الآن</button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
