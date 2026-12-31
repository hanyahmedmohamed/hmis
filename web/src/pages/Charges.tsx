import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { printStatement } from '../printStatement';
import ChargeLimits from './ChargeLimits';

interface Enc { encounterNo: string; billClosedAt: string | null; id: string; fullName: string; mrn: string; at: string; complaint?: string; companyId: string | null; companyName: string | null; listName: string | null; isCash: boolean }
interface Svc { id: string; name: string; category: string }
interface Company { id: string; name: string; listName: string; isCash: boolean }
interface Charge {
  id: string; description: string; category: string; qty: number; unitPrice: string; status: 'unpaid' | 'paid' | 'cancelled';
  companyId: string | null; isCash: boolean; invoiceId: string | null; labStatus: string | null; radStatus: string | null;
  copayType: string | null; copayValue: string | null; parentId: string | null;
}

interface Supply { id: string; category: string; name: string; qty: number; unitPrice: string; invoiced: boolean }

interface Summary {
  fullName: string; mrn: string; gender: string; years: number; months: number; encounterNo: string; companyName: string | null;
  admittedAt: string; dischargedAt: string | null; expectedOut: string | null; room: string; bed: string;
  doctorName: string | null; secondDoctorId: string | null; doctors: { id: string; name: string }[]; operations: string[];
  patientShare: number; insurerShare: number; discount: number; due: number; paid: number; remaining: number;
}
const when = (d: string | null) => (d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

const STATUS: Record<string, string> = { unpaid: 'مستني الدفع', paid: 'مدفوع', cancelled: 'ملغي' };
const EXEC: Record<string, string> = { ordered: 'في الانتظار', completed: 'اتنفذ', reported: 'اتنفذ', cancelled: 'ملغي' };
const money = (n: number) => n.toFixed(2);
const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function Charges({ kind }: { kind: 'outpatient' | 'inpatient' }) {
  const { user, hasRole, can } = useAuth();
  const canPay = user?.role === 'admin' || hasRole('receptionist');
  const [encs, setEncs] = useState<Enc[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [refId, setRefId] = useState('');
  const [charges, setCharges] = useState<Charge[]>([]);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Svc[]>([]);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [sel, setSel] = useState<string[]>([]);
  const [supplies, setSupplies] = useState<Supply[]>([]);
  const [msg, setMsg] = useState('');
  const [copayType, setCopayType] = useState('');
  const [copayValue, setCopayValue] = useState('');
  const [edit, setEdit] = useState<{ id: string; type: string; value: string } | null>(null);
  const [split, setSplit] = useState<{ company: string | null; lines: { id?: string; description: string; total: number; company: number }[] } | null>(null);
  const enc = encs.find((e) => e.id === refId);
  const [info, setInfo] = useState<Summary | null>(null);
  const [infoKey, setInfoKey] = useState(0);
  useEffect(() => {
    setInfo(null);
    if (kind !== 'inpatient' || !canPay || !refId) return;
    let current = true;
    api.get(`/admissions/${refId}/summary`)
      .then((r) => { if (current) setInfo(r.data); })
      .catch((e) => { if (current) setMsg(errMsg(e)); });
    return () => { current = false; };
  }, [kind, canPay, refId, charges, infoKey]);
  async function setSecondDoctor(doctorId: string) {
    try {
      await api.post(`/admissions/${refId}/second-doctor`, { doctorId: doctorId || null });
      setInfoKey((k) => k + 1);
    } catch (e) { setMsg(errMsg(e)); }
  }
  const total = (c: Charge) => c.qty * Math.round(Number(c.unitPrice) * 100);
  const live = charges.filter((c) => c.status !== 'cancelled');
  const sum = (list: Charge[]) => list.reduce((s, c) => s + total(c), 0) / 100;
  const payable = charges.filter((c) => c.status === 'unpaid' && !c.invoiceId && c.isCash && kind === 'outpatient');

  const loadEncs = () => api.get('/charges/encounters', { params: { kind } }).then((r) => setEncs(r.data)).catch((e) => setMsg(errMsg(e)));
  const loadCharges = (id = refId) => (id ? api.get('/charges', { params: { refId: id } }).then((r) => setCharges(r.data)).catch((e) => setMsg(errMsg(e))) : setCharges([]));

  useEffect(() => { setRefId(''); setCharges([]); setSel([]); loadEncs(); if (kind === 'outpatient') api.get('/charges/companies').then((r) => setCompanies(r.data)); }, [kind]);
  useEffect(() => { setSel([]); setEdit(null); loadCharges(); }, [refId]);
  useEffect(() => {
    setSupplies([]);
    if (!refId) return;
    let current = true;
    api.get('/charges/supplies', { params: { refId } })
      .then((r) => { if (current) setSupplies(r.data); })
      .catch((e) => setMsg(errMsg(e)));
    return () => { current = false; };
  }, [refId, charges]);
  // تقسيم المريض / الشركة بيتحدث مع أي تغيير في البنود
  useEffect(() => {
    setSplit(null);
    if (!refId || (!charges.length && !supplies.length)) return;
    let current = true;
    api.get(kind === 'inpatient' ? `/admissions/${refId}/shares` : `/charges/visit/${refId}/shares`)
      .then((r) => { if (current) setSplit(r.data); })
      .catch(() => {}); // اللي مالوش صلاحية على الحساب بيشوف البنود من غير تقسيم
    return () => { current = false; };
  }, [charges, supplies]);

  const suppliesTotal = supplies.reduce((s, x) => s + x.qty * Math.round(Number(x.unitPrice) * 100), 0) / 100;

  const shareOf = (c: Charge): [string, string] => {
    if (!split || c.status !== 'unpaid' || c.invoiceId) return ['—', '—'];
    if (!split.company) return [money(total(c) / 100), money(0)];
    const l = split.lines.find((x) => x.id === c.id);
    if (!l) return kind === 'inpatient' ? ['ضمن العملية', ''] : ['—', '—'];
    return [money(l.total - l.company), money(l.company)];
  };

  async function search() {
    try { setFound((await api.get('/charges/services', { params: { q } })).data); } catch (e) { setMsg(errMsg(e)); }
  }
  async function add(s: Svc) {
    try {
      await api.post('/charges', { kind, refId, serviceId: s.id, qty: qty[s.id] || 1, ...(copayType && copayValue !== '' ? { copayType, copayValue: Number(copayValue) } : {}) });
      setCopayType(''); setCopayValue(''); setSplit(null);
      setMsg(`تمت إضافة ${s.name}`); loadCharges();
    } catch (e) { setMsg(errMsg(e)); }
  }
  async function cancel(id: string) {
    const reason = window.prompt('سبب الإلغاء:')?.trim();
    if (!reason) return;
    try { await api.patch(`/charges/${id}/cancel`, { reason }); setMsg('تم الإلغاء'); loadCharges(); } catch (e) { setMsg(errMsg(e)); }
  }
  async function setPayer(companyId: string) {
    if (live.some((c) => c.status === 'unpaid') && !window.confirm('هيتعاد تسعير البنود غير المدفوعة بقايمة الدافع الجديد. تكمل؟')) return;
    try {
      const r = (await api.patch(`/charges/visit/${refId}/payer`, { companyId: companyId || null })).data;
      setMsg(r.repriced ? `تم تغيير الدافع وإعادة تسعير ${r.repriced} بند` : 'تم تغيير الدافع');
      await loadEncs(); loadCharges();
    } catch (e) { setMsg(errMsg(e)); }
  }
  async function pay() {
    try {
      const r = (await api.post('/charges/pay', { chargeIds: sel })).data;
      setMsg(`تم التحصيل: إيصال ${r.number} بمبلغ ${r.amount}`); setSel([]); loadCharges();
    } catch (e) { setMsg(errMsg(e)); }
  }

  async function makeInvoice() {
    if (!window.confirm('إصدار فاتورة بكل اللي لسه منزلش في فاتورة؟')) return;
    try {
      const r = (await api.post(`/charges/visit/${refId}/invoice`)).data;
      setMsg(`صدرت فاتورة ${r.number} بمبلغ ${r.total}`); loadCharges();
    } catch (e) { setMsg(errMsg(e)); }
  }

  const closed = !!enc?.billClosedAt;
  async function bill(action: 'close' | 'open') {
    const reason = action === 'open' ? window.prompt('سبب فتح الفاتورة:')?.trim() : undefined;
    if (action === 'open' && !reason) return;
    if (action === 'close' && !window.confirm('قفل الفاتورة؟ مش هينفع حد يعدل فيها غير لما تتفتح.')) return;
    try {
      await api.post(`/charges/bill/${refId}/${action}`, { reason });
      setMsg(action === 'close' ? 'اتقفلت الفاتورة' : 'اتفتحت الفاتورة');
      await loadEncs(); loadCharges();
    } catch (e) { setMsg(errMsg(e)); }
  }
  async function editQty(c: Charge) {
    const value = window.prompt('الكمية الجديدة:', String(c.qty));
    if (!value) return;
    try { await api.patch(`/charges/${c.id}/qty`, { qty: Number(value) }); setMsg('تم التعديل'); loadCharges(); } catch (e) { setMsg(errMsg(e)); }
  }

  async function saveCopay() {
    if (!edit) return;
    if (edit.type && edit.value === '') return setMsg('اكتب قيمة التحمّل');
    try {
      await api.patch(`/charges/${edit.id}/copay`, { copayType: edit.type || null, copayValue: edit.type ? Number(edit.value) : null });
      setEdit(null); setMsg('تم تعديل التحمّل'); loadCharges();
    } catch (e) { setMsg(errMsg(e)); }
  }

  const [gone, setGone] = useState<{ id: string; fullName: string; mrn: string; at: string }[]>([]);
  const [goneId, setGoneId] = useState('');
  useEffect(() => {
    setGoneId('');
    if (kind === 'inpatient' && canPay) api.get('/charges/discharged').then((r) => setGone(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [kind, canPay]);

  async function print(detailed: boolean, id = refId) {
    // النافذة بتتفتح قبل الطلب عشان المتصفح ميمنعهاش
    const win = window.open('', '_blank', 'width=900,height=900');
    if (!win) return setMsg('اسمح بالنوافذ المنبثقة عشان تطبع');
    try {
      printStatement(win, (await api.get(kind === 'inpatient' ? `/admissions/${id}/statement` : `/charges/visit/${id}/statement`)).data, detailed);
    } catch (e) { win.close(); setMsg(errMsg(e)); }
  }

  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const selTotal = sum(charges.filter((c) => sel.includes(c.id)));

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>{kind === 'outpatient' ? 'حساب المريض — الخارجي' : 'حساب المريض — الداخلي'}</h1>
        <Link to="/">الرئيسية</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      <select value={refId} onChange={(e) => setRefId(e.target.value)} style={{ padding: 8, minWidth: 320 }}>
        <option value="">{kind === 'outpatient' ? 'اختار الزيارة' : 'اختار المريض المحجوز'}</option>
        {encs.map((e) => (
          <option key={e.id} value={e.id}>#{e.encounterNo} {e.billClosedAt ? '🔒 ' : ''}{e.fullName} ({e.mrn}){e.complaint ? ` — ${e.complaint}` : ''}{e.companyName ? ` — ${e.companyName}` : ' — من غير شركة'}</option>
        ))}
      </select>

      {enc && (
        <>
          {info && (
            <div style={{ border: '1px solid #d1d5db', borderRadius: 8, padding: 12, marginTop: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                <div>اسم المريض: <b>{info.fullName}</b></div>
                <div>رقم المريض: <b>{info.mrn}</b></div>
                <div>النوع / السن: <b>{/^m/i.test(info.gender) ? 'ذكر' : 'أنثى'} <bdi dir="ltr">{info.years} Y {info.months} M</bdi></b></div>
                <div>رقم الزيارة: <b>{info.encounterNo}</b></div>
                <div>التعاقد "الشركة": <b>{info.companyName ?? '—'}</b></div>
                <div>الدخول: <b><bdi dir="ltr">{when(info.admittedAt)}</bdi></b></div>
                <div>{info.dischargedAt ? 'الخروج' : 'الخروج المتوقع'}: <b><bdi dir="ltr">{when(info.dischargedAt ?? info.expectedOut)}</bdi></b></div>
                <div>الغرفة: <b>{info.room}</b> <small>(سرير {info.bed})</small></div>
                <div>الدكتور: <b>{info.doctorName ?? '—'}</b></div>
                <div>الدكتور الثاني:{' '}
                  <select value={info.secondDoctorId ?? ''} onChange={(e) => setSecondDoctor(e.target.value)} style={{ padding: 4 }}>
                    <option value="">—</option>
                    {info.doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>العملية: <b>{info.operations.join(' + ') || '—'}</b></div>
              </div>
              <hr />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                <span>إجمالي حصة المريض: <b>{money(info.patientShare)}</b></span>
                <span>إجمالي حصة شركة التأمين: <b>{money(info.insurerShare)}</b></span>
                <span>الخصم: <b>{money(info.discount)}</b></span>
                <span>المبلغ المطلوب: <b>{money(info.due)}</b></span>
                <span>المدفوع: <b>{money(info.paid)}</b></span>
                <span>المبلغ المتبقي: <b style={{ color: info.remaining > 0 ? '#dc2626' : '#16a34a' }}><bdi dir="ltr">{money(info.remaining)}</bdi></b></span>
              </div>
            </div>
          )}
          <p>
            رقم الزيارة: <b>{kind === 'inpatient' ? 'IP' : 'OP'}-{enc.encounterNo}</b> — الفاتورة: <b style={{ color: closed ? '#dc2626' : '#16a34a' }}>{closed ? 'مقفولة' : 'مفتوحة'}</b>{' '}
            {!closed && canPay && <button onClick={() => bill('close')}>قفل الفاتورة</button>}
            {closed && can('billing.reopen') && <button onClick={() => bill('open')}>فتح الفاتورة</button>}
          </p>
          <p>
            الشركة: <b>{enc.companyName ?? 'مش محددة'}</b>
            {enc.listName && <> — قايمة الأسعار: <b>{enc.listName}</b></>}
            {enc.companyName && <small> ({enc.isCash ? 'كاش، بإيصال' : 'آجل، على الشركة'})</small>}
            {kind === 'outpatient' && (
              <select value={enc.companyId ?? ''} onChange={(e) => e.target.value && setPayer(e.target.value)} style={{ marginRight: 8, padding: 4 }}>
                {!enc.companyId && <option value="">اختار الشركة</option>}
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.listName}</option>)}
              </select>
            )}
            {kind === 'outpatient' && charges.some((c) => c.status === 'paid') && <small> (فيه بنود مدفوعة، التغيير محتاج مرتجع الأول)</small>}
          </p>
          {!enc.companyId && <p style={{ color: '#b45309' }}>اختار شركة المريض عشان تقدر تضيف خدمات.</p>}

          {enc.companyId && !closed && <h3>إضافة خدمة</h3>}
          {enc.companyId && !closed && <div style={{ display: 'flex', gap: 8 }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} placeholder="اسم الخدمة" style={{ padding: 8, flex: 1 }} />
            <button onClick={search}>بحث</button>
            {can('screen.edit-copay') && (
              <>
                <select value={copayType} onChange={(e) => setCopayType(e.target.value)}>
                  <option value="">التحمّل: حسب العقد</option><option value="pct">نسبة %</option><option value="amount">مبلغ للوحدة</option>
                </select>
                {copayType && <input type="number" min={0} step="0.01" value={copayValue} onChange={(e) => setCopayValue(e.target.value)} placeholder="القيمة" style={{ width: 80 }} />}
              </>
            )}
          </div>}
          {enc.companyId && !closed && found.length > 0 && (
            <table style={{ width: '100%', marginTop: 8 }}>
              <tbody>
                {found.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td><td>{s.category}</td>
                    <td><input type="number" min={1} value={qty[s.id] ?? 1} onChange={(e) => setQty({ ...qty, [s.id]: Number(e.target.value) })} style={{ width: 60 }} /></td>
                    <td><button onClick={() => add(s)}>إضافة</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h3>الخدمات المحمّلة</h3>
          <table style={{ width: '100%' }}>
            <thead><tr><th></th><th>الخدمة</th><th>القسم</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th><th>على المريض</th><th>على الشركة</th><th>الحساب</th><th>التنفيذ</th><th></th></tr></thead>
            <tbody>
              {charges.map((c) => (
                <tr key={c.id} style={{ opacity: c.status === 'cancelled' ? 0.5 : 1 }}>
                  <td>{canPay && payable.some((p) => p.id === c.id) && <input type="checkbox" checked={sel.includes(c.id)} onChange={() => toggle(c.id)} />}</td>
                  <td>{c.description}</td><td>{c.category}</td><td>{c.qty}</td>
                  <td>{money(Number(c.unitPrice))}</td><td>{money(total(c) / 100)}</td>
                  {c.status === 'cancelled' ? <><td /><td /></> : <><td>{shareOf(c)[0]}</td><td>{shareOf(c)[1]}</td></>}
                  <td>{c.invoiceId ? 'في فاتورة' : c.status === 'unpaid' && !c.isCash ? 'على الشركة' : STATUS[c.status]}</td>
                  <td>{c.labStatus || c.radStatus ? EXEC[(c.labStatus ?? c.radStatus)!] : ''}</td>
                  <td>{!closed && c.status === 'unpaid' && !c.invoiceId && <><button onClick={() => editQty(c)}>تعديل</button> <button onClick={() => cancel(c.id)}>إلغاء</button></>}
                    {!closed && can('screen.edit-copay') && !c.isCash && !c.parentId && c.status === 'unpaid' && !c.invoiceId && (
                      edit?.id === c.id ? (
                        <span>
                          <select value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })}>
                            <option value="">حسب العقد</option><option value="pct">نسبة %</option><option value="amount">مبلغ للوحدة</option>
                          </select>
                          {edit.type && <input type="number" min={0} step="0.01" value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} style={{ width: 80 }} />}
                          <button onClick={saveCopay}>حفظ</button> <button onClick={() => setEdit(null)}>رجوع</button>
                        </span>
                      ) : (
                        <button onClick={() => setEdit({ id: c.id, type: c.copayType ?? '', value: c.copayValue == null ? '' : String(Number(c.copayValue)) })}>التحمّل</button>
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>إجمالي البنود: <b>{money(sum(live))}</b></p>

          {kind === 'inpatient' && can('screen.edit-copay') && (
            <ChargeLimits key={enc.id + enc.companyId} refId={enc.id} disabled={closed}
              onSaved={() => { setMsg('تم حفظ التحمّل'); loadCharges(); }} onError={(e) => setMsg(errMsg(e))} />
          )}

          <h3>الأدوية والمستلزمات المنصرفة</h3>
          {supplies.length === 0 ? <p style={{ color: '#6b7280' }}>مفيش حاجة اتصرفت.</p> : (
            <table style={{ width: '100%' }}>
              <thead><tr><th>الصنف</th><th>القسم</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th><th>الحساب</th></tr></thead>
              <tbody>
                {supplies.map((x) => (
                  <tr key={x.id}>
                    <td>{x.name}</td><td>{x.category}</td><td>{x.qty}</td>
                    <td style={Number(x.unitPrice) ? undefined : { color: '#dc2626' }}>{Number(x.unitPrice) ? money(Number(x.unitPrice)) : 'من غير سعر'}</td>
                    <td>{money(x.qty * Number(x.unitPrice))}</td>
                    <td>{x.invoiced ? 'في فاتورة' : 'لسه'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p>إجمالي المنصرف: <b>{money(suppliesTotal)}</b> — الإجمالي كله: <b>{money(sum(live) + suppliesTotal)}</b></p>
          {kind === 'inpatient' && supplies.length > 0 && <p style={{ color: '#6b7280' }}>في مرضى العمليات، المنصرف داخل سعر العملية لحد الحد المسموح، والزيادة بس بتتحسب.</p>}
          {split?.company && (
            <p>
              كل اللي لسه منزلش في فاتورة{kind === 'inpatient' ? ' (بالإقامة والعمليات)' : ''}: على المريض{' '}
              <b>{money(split.lines.reduce((t, l) => t + l.total - l.company, 0))}</b>، وعلى {split.company}{' '}
              <b>{money(split.lines.reduce((t, l) => t + l.company, 0))}</b>
            </p>
          )}
          {canPay && payable.length > 0 && (
            <button onClick={pay} disabled={!sel.length} style={{ padding: 10 }}>تحصيل المحدد ({money(selTotal)}) وإصدار إيصال</button>
          )}
          {canPay && kind === 'outpatient' && <button onClick={makeInvoice} style={{ padding: 10, marginRight: 8 }}>إصدار فاتورة</button>}
          {canPay && <button onClick={() => print(false)} style={{ padding: 10, marginRight: 8 }}>طباعة إجمالي</button>}
          {canPay && <button onClick={() => print(true)} style={{ padding: 10, marginRight: 8 }}>طباعة تفصيلي</button>}
          {kind === 'inpatient' && <p style={{ color: '#6b7280' }}>الخدمات دي بتنزل في فاتورة الخروج.</p>}
        </>
      )}
      {kind === 'inpatient' && canPay && (
        <div style={{ marginTop: 24 }}>
          <h3>طباعة فاتورة مريض خرج</h3>
          <select value={goneId} onChange={(e) => setGoneId(e.target.value)} style={{ padding: 8, minWidth: 320 }}>
            <option value="">اختار المريض</option>
            {gone.map((g) => <option key={g.id} value={g.id}>{g.fullName} ({g.mrn}) — {new Date(g.at).toLocaleDateString('en-GB')}</option>)}
          </select>
          <button disabled={!goneId} onClick={() => print(false, goneId)} style={{ padding: 8, marginRight: 8 }}>طباعة إجمالي</button>
          <button disabled={!goneId} onClick={() => print(true, goneId)} style={{ padding: 8, marginRight: 8 }}>طباعة تفصيلي</button>
        </div>
      )}
    </div>
  );
}
