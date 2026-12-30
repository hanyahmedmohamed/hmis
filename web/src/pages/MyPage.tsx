import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { box, button, cell, errMsg, input } from './accountsUi';

type Row = Record<string, any>;
const TABS = [['home', 'الرئيسية'], ['attendance', 'الحضور'], ['leave-request', 'الإجازات والعطلات'], ['missions', 'المأموريات الخارجية'],
  ['permits', 'الأذونات'], ['shift-change', 'طلبات تغيير الوردية'], ['pay', 'مفردات المرتب'], ['advances', 'سلفة من الراتب']];
const STATUS: Record<string, string> = { pending: 'في الانتظار', approved: 'معتمد', rejected: 'مرفوض' };
const empty = { title: '', fromDate: '', toDate: '', amount: '' };

function Table({ head, rows }: { head: string[]; rows: unknown[][] }) {
  if (!rows.length) return <p style={{ color: '#64748b' }}>مفيش بيانات</p>;
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr>{head.map((h) => <th key={h} style={cell}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} style={cell}>{String(v ?? '—')}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Tiles({ title, items }: { title: string; items: [string, unknown][] }) {
  return (
    <section style={{ ...box, flex: '1 1 320px' }}>
      <h3 style={{ marginTop: 0 }}>{title}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', color: 'white', textAlign: 'center' }}>
        {items.map(([label, n], i) => (
          <div key={label} style={{ background: ['#2f9fdc', '#13b6cf', '#2dbfbb'][i], padding: '24px 4px' }}>
            <div style={{ fontSize: 30 }}>{String(n ?? '—')}</div>{label}
          </div>
        ))}
      </div>
    </section>
  );
}

export default function MyPage() {
  const { logout } = useAuth();
  const [tab, setTab] = useState('home');
  const [month, setMonth] = useState(() => new Date().toLocaleDateString('en-CA').slice(0, 7));
  const [data, setData] = useState<Row | null>(null);
  const [f, setF] = useState(empty);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(() => api.get('/my', { params: { month } })
    .then((r) => setData(r.data)).catch((e) => setError(errMsg(e))), [month]);
  useEffect(() => { setData(null); setError(''); load(); }, [load]);

  function open(next: string) { setTab(next); setF(empty); setError(''); setMsg(''); }

  async function send(e: FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      await api.post('/my/requests', {
        type: tab, title: f.title, fromDate: f.fromDate, toDate: f.toDate || undefined,
        amount: f.amount ? Number(f.amount) : undefined,
      });
      setF(empty); setMsg('الطلب اتبعت ومنتظر الاعتماد'); load();
    } catch (err) { setError(errMsg(err)); }
  }

  const reqRows = (list: Row[]) => list.map((r) => [r.title, r.fromDate, r.toDate, r.amount, STATUS[r.status]]);
  const reqHead = ['البيان', 'من', 'إلى', 'القيمة', 'الحالة'];
  const isRequest = !['home', 'attendance', 'pay', 'team'].includes(tab);
  const tabs = data?.isManager || tab === 'team' ? [...TABS, ['team', `طلبات موظفيني${data ? ` (${data.team.length})` : ''}`]] : TABS;

  async function decide(id: string, approve: boolean) {
    setError(''); setMsg('');
    try {
      await api.patch(`/my/approvals/${id}`, { approve });
      setMsg(approve ? 'تم الاعتماد' : 'تم الرفض');
    } catch (err) { setError(errMsg(err)); }
    load();
  }

  function content(d: Row) {
    const b = d.balance;
    const pending = (t: string) => d.requests.filter((r: Row) => r.type === t && r.status === 'pending').length;
    const thisMonth = d.requests.filter((r: Row) => (r.fromDate ?? r.createdAt).startsWith(month));
    if (tab === 'home') return (
      <>
        <section style={box}>
          <h3 style={{ margin: '0 0 8px' }}>{d.employee.fullName} <small>({d.employee.code})</small></h3>
          <span style={{ background: d.employee.isActive ? '#059b31' : '#b91c1c', color: 'white', padding: '2px 8px', borderRadius: 4 }}>
            {d.employee.isActive ? 'على رأس العمل' : 'موقوف'}
          </span>
          <p>{d.employee.jobTitle} ({d.employee.department})</p>
          <p>المدير المباشر: <b>{d.employee.manager ?? '—'}</b></p>
        </section>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <Tiles title="رصيد الأجازات" items={[['الرصيد الكلى', b.days === null ? null : b.days + b.carried], ['أجازات الشهر', d.leaves.length], ['الرصيد الحالى', b.remaining]]} />
          <Tiles title="في انتظار الموافقة" items={[['الأجازات', pending('leave-request')], ['المأموريات', pending('missions')], ['الأذونات', pending('permits')]]} />
        </div>
        <section style={box}><h3>معاملات الشهر</h3><Table head={reqHead} rows={reqRows(thisMonth)} /></section>
      </>
    );
    if (tab === 'team') return (
      <section style={{ ...box, display: 'grid', gap: 12 }}>
        {!d.team.length && <p style={{ color: '#64748b' }}>مفيش طلبات في انتظارك</p>}
        {d.team.map((r: Row) => (
          <div key={r.id} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: 8 }}>
            <b>{r.employee}</b>
            <span>{TABS.find(([k]) => k === r.type)?.[1]}: {r.title}</span>
            <span>{r.fromDate}{r.toDate && r.toDate !== r.fromDate ? ` إلى ${r.toDate}` : ''}</span>
            {r.amount && <span>القيمة {r.amount}</span>}
            <button style={button} onClick={() => decide(r.id, true)}>اعتماد</button>
            <button onClick={() => decide(r.id, false)}>رفض</button>
          </div>
        ))}
      </section>
    );
    if (tab === 'attendance') return (
      <section style={box}><Table head={['التاريخ', 'حضور', 'انصراف', 'تأخير (دقيقة)']} rows={d.attendance.map((a: Row) => [a.date, a.in, a.out, a.late])} /></section>
    );
    if (tab === 'pay') return (
      <section style={box}>
        <p>حساب تقديري من المرتب الأساسي والحضور، ومش بيشمل البدلات والمكافآت والاستقطاعات.</p>
        <Table head={['الأساسى', 'خصم الغياب', 'خصم التأخير', 'الإضافى', 'الصافى']} rows={d.pay ? [[d.pay.base, d.pay.absence, d.pay.lateness, d.pay.overtime, d.pay.net]] : []} />
      </section>
    );
    return (
      <>
        <section style={box}><h3>طلباتى</h3><Table head={reqHead} rows={reqRows(d.requests.filter((r: Row) => r.type === tab))} /></section>
        {tab === 'leave-request' && (
          <>
            <section style={box}><h3>أيام أجازتى في الشهر</h3><Table head={['التاريخ']} rows={d.leaves.map((l: Row) => [l.date])} /></section>
            <section style={box}><h3>العطلات الرسمية</h3><Table head={['العطلة', 'من', 'إلى']} rows={d.holidays.map((h: Row) => [h.title, h.fromDate, h.toDate])} /></section>
          </>
        )}
      </>
    );
  }

  return (
    <div dir="rtl" style={{ display: 'flex', flexWrap: 'wrap', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <nav style={{ flex: '1 0 200px', maxWidth: '100%', background: '#043b6e', color: 'white', display: 'flex', flexDirection: 'column' }}>
        {tabs.map(([k, label]) => (
          <button key={k} onClick={() => open(k)} style={{ background: tab === k ? '#0660a8' : 'transparent', color: 'white', border: 'none', padding: 12, textAlign: 'start', cursor: 'pointer' }}>{label}</button>
        ))}
        <Link to="/" style={{ color: 'white', padding: 12 }}>باقى النظام</Link>
        <button onClick={logout} style={{ margin: 12 }}>تسجيل خروج</button>
      </nav>
      <main style={{ flex: '999 1 360px', minWidth: 0, padding: 20, display: 'grid', gap: 16, alignContent: 'start' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>{tabs.find(([k]) => k === tab)?.[1]}</h2>
          <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        </div>
        {isRequest && (
          <form onSubmit={send} style={{ ...box, display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
            <label>{tab === 'shift-change' ? 'الوردية المطلوبة والسبب' : 'السبب / البيان'}<input style={input} required minLength={2} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
            <label>من تاريخ<input style={input} type="date" required value={f.fromDate} onChange={(e) => setF({ ...f, fromDate: e.target.value })} /></label>
            {tab !== 'advances' && <label>إلى تاريخ<input style={input} type="date" min={f.fromDate} value={f.toDate} onChange={(e) => setF({ ...f, toDate: e.target.value })} /></label>}
            {tab === 'advances' && <label>القيمة<input style={input} type="number" min={1} required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></label>}
            <div style={{ alignSelf: 'end' }}><button type="submit" style={button}>إرسال الطلب</button></div>
          </form>
        )}
        {error && <p role="alert" style={{ color: '#dc2626', margin: 0 }}>{error}</p>}
        {msg && <p style={{ color: '#16a34a', margin: 0 }}>{msg}</p>}
        {data ? content(data) : !error && <p>جارٍ التحميل...</p>}
      </main>
    </div>
  );
}
