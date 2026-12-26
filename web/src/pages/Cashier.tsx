import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Charge { id: string; patientId: string; description: string; qty: number; amount: string; fullName: string; mrn: string }
interface Adm { id: string; fullName: string; mrn: string; balance: string }
interface Receipt { id: string; number: string; kind: string; amount: string; createdAt: string; fullName: string; mrn: string }
const errMsg = (e: unknown) => String((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'حصل خطأ');
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function print(r: Receipt) {
  const w = window.open('', '_blank', 'width=400,height=500');
  if (!w) return;
  w.document.write(`<body dir="rtl" style="font-family:sans-serif"><h3>${r.kind === 'refund' ? 'إيصال رد' : 'إيصال استلام'} ${esc(r.number)}</h3>
    <p>المريض: ${esc(r.fullName)} (${esc(r.mrn)})</p><p>المبلغ: ${esc(r.amount)}</p><p>${esc(new Date(r.createdAt).toLocaleString('ar-EG'))}</p></body>`);
  w.document.close();
  w.print();
}

function Receipts({ rows }: { rows: Receipt[] }) {
  const net = rows.reduce((s, r) => s + (r.kind === 'refund' ? -1 : 1) * Math.round(Number(r.amount) * 100), 0) / 100;
  return (
    <>
      <h2>إيصالاتي النهارده (الصافي {net.toFixed(2)})</h2>
      <table style={{ width: '100%' }}>
        <thead><tr><th>الإيصال</th><th>المريض</th><th>النوع</th><th>المبلغ</th><th></th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}><td>{r.number}</td><td>{r.fullName} ({r.mrn})</td><td>{r.kind === 'refund' ? 'رد' : 'استلام'}</td><td>{r.amount}</td>
            <td><button onClick={() => print(r)}>طباعة</button></td></tr>
        ))}</tbody>
      </table>
    </>
  );
}

export function CashierOut() {
  const [data, setData] = useState<{ charges: Charge[]; receipts: Receipt[] }>({ charges: [], receipts: [] });
  const [picked, setPicked] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => { api.get('/cashier/outpatient').then((r) => { setData(r.data); setPicked([]); }).catch((e) => setMsg(errMsg(e))); };
  useEffect(load, []);

  const chosen = data.charges.filter((c) => picked.includes(c.id));
  const total = chosen.reduce((s, c) => s + Math.round(Number(c.amount) * 100), 0) / 100;
  // الإيصال لمريض واحد
  const toggle = (c: Charge) => setPicked(picked.includes(c.id) ? picked.filter((x) => x !== c.id)
    : [...chosen.filter((x) => x.patientId === c.patientId).map((x) => x.id), c.id]);

  async function pay() {
    setBusy(true);
    try {
      const r = (await api.post('/charges/pay', { chargeIds: picked })).data;
      setMsg(`تم التحصيل. ${r.number} بمبلغ ${r.amount}`);
      load();
    } catch (e) { setMsg(errMsg(e)); }
    setBusy(false);
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>خزينة المرضى الخارجي</h1><Link to="/">الرئيسية</Link></header>
      {msg && <p>{msg}</p>}
      <input placeholder="بحث باسم المريض أو رقمه" value={q} onChange={(e) => setQ(e.target.value)} />
      <table style={{ width: '100%' }}>
        <thead><tr><th></th><th>المريض</th><th>الخدمة</th><th>الكمية</th><th>المبلغ</th></tr></thead>
        <tbody>{data.charges.filter((c) => `${c.fullName} ${c.mrn}`.includes(q.trim())).map((c) => (
          <tr key={c.id}><td><input type="checkbox" checked={picked.includes(c.id)} onChange={() => toggle(c)} /></td>
            <td>{c.fullName} ({c.mrn})</td><td>{c.description}</td><td>{c.qty}</td><td>{c.amount}</td></tr>
        ))}</tbody>
      </table>
      <button disabled={!picked.length || busy} onClick={pay}>تحصيل {total.toFixed(2)}</button>
      <Receipts rows={data.receipts} />
    </div>
  );
}

export function CashierIn() {
  const [data, setData] = useState<{ admissions: Adm[]; receipts: Receipt[] }>({ admissions: [], receipts: [] });
  const [amount, setAmount] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => { api.get('/cashier/inpatient').then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e))); };
  useEffect(load, []);

  async function send(a: Adm, kind: 'deposits' | 'refunds') {
    const value = Number(amount[a.id]);
    if (!(value > 0)) { setMsg('اكتب المبلغ'); return; }
    if (!window.confirm(`${kind === 'deposits' ? 'استلام' : 'رد'} ${value} — ${a.fullName}؟`)) return;
    setBusy(true);
    try {
      const r = (await api.post(`/admissions/${a.id}/${kind}`, { amount: value })).data;
      setMsg(`تم. إيصال ${r.number} بمبلغ ${r.amount}`);
      setAmount({ ...amount, [a.id]: '' });
      load();
    } catch (e) { setMsg(errMsg(e)); }
    setBusy(false);
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>خزينة المرضى الداخلي</h1><Link to="/">الرئيسية</Link></header>
      {msg && <p>{msg}</p>}
      <input placeholder="بحث باسم المريض أو رقمه" value={q} onChange={(e) => setQ(e.target.value)} />
      <table style={{ width: '100%' }}>
        <thead><tr><th>المريض</th><th>رصيد تحت الحساب</th><th>المبلغ</th><th></th></tr></thead>
        <tbody>{data.admissions.filter((a) => `${a.fullName} ${a.mrn}`.includes(q.trim())).map((a) => (
          <tr key={a.id}><td>{a.fullName} ({a.mrn})</td><td>{a.balance}</td>
            <td><input type="number" min="0.01" step="0.01" value={amount[a.id] ?? ''} onChange={(e) => setAmount({ ...amount, [a.id]: e.target.value })} /></td>
            <td><button disabled={busy} onClick={() => send(a, 'deposits')}>استلام</button>{' '}
              <button disabled={busy} onClick={() => send(a, 'refunds')}>رد</button></td></tr>
        ))}</tbody>
      </table>
      <Receipts rows={data.receipts} />
    </div>
  );
}
