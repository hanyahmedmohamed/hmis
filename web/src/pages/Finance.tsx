import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';

// f: p=الجهة، r=المرجع، d=تاريخ الاستحقاق، a=المبلغ، n=النسبة
type Item = { label: string; f?: string; party?: string; link?: string; soon?: boolean };
const groups: [string, Record<string, Item>][] = [
  ['الخزينة والبنوك', {
    payments: { label: 'المدفوعات', f: 'pra', party: 'المدفوع له' },
    receipts: { label: 'المقبوضات', f: 'pra', party: 'المستلم منه' },
    approvals: { label: 'اعتماد المدفوعات/المقبوضات' },
    'cheques-in': { label: 'الشيكات المستلمة', f: 'prda', party: 'من' },
    'cheques-out': { label: 'الشيكات الصادرة', f: 'prda', party: 'إلى' },
    'salary-transfer': { label: 'تحويل الرواتب', link: '/payroll' },
  }],
  ['الحسابات العامة', {
    journal: { label: 'القيود المحاسبية', f: 'r' },
    'close-period': { label: 'إغلاق الفترات المالية' },
    'open-period': { label: 'فتح الفترات المالية المغلقة' },
    budget: { label: 'الميزانية', f: 'pa', party: 'البند' },
    'budget-collection': { label: 'الميزانية والتحصيل', link: '/finance/budget-collection' },
    'post-treasury': { label: 'ترحيل قيود الخزينة', link: '/finance/post-treasury' },
    'post-pharmacy': { label: 'ترحيل قيود الصيدلية', link: '/finance/post-pharmacy' },
  }],
  ['الأطباء', {
    'doctor-prices': { label: 'أسعار الأطباء في العيادة', f: 'pa', party: 'الطبيب' },
    'doctor-rates': { label: 'نسب و معدلات الأطباء', f: 'pn', party: 'الطبيب' },
    'doctor-exceptions': { label: 'نسب الأطباء المستثناه', f: 'pn', party: 'الطبيب' },
    'doctor-fees': { label: 'ترحيل أتعاب الأطباء', link: '/finance/post-doctor-fees' },
  }],
  ['الفواتير والتسعير', {
    pricing: { label: 'إستراتيجية تسعير الأصناف', link: '/pricing-tiers' },
    'insurance-invoice': { label: 'إنشاء فاتورة الشركات', link: '/claims' },
    'discount-notes': { label: 'إشعار الخصم (للفواتير)', f: 'pra', party: 'المريض / الشركة' },
    'e-invoice': { label: 'الفاتورة والإيصال الإلكتروني', link: '/finance/e-invoice' },
  }],
  ['الأصول الثابتة', {
    'asset-groups': { label: 'مجموعات الأصول الثابتة', f: 'n' },
    assets: { label: 'الأصول الثابتة', f: 'pran', party: 'المجموعة' },
    'asset-moves': { label: 'حركات الأصول الثابتة', f: 'pra', party: 'الأصل' },
    depreciation: { label: 'إهلاكات الأصول' },
  }],
];
const items: Record<string, Item> = Object.assign({}, ...groups.map((g) => g[1]));

type Line = { account: string; debit: string; credit: string };
type Row = { id: string; type: string; date: string; dueDate: string | null; title: string; party: string | null; ref: string | null; amount: string | null; rate: string | null; status: string; lines: { account: string; debit: number; credit: number }[] | null };
const STATUS: Record<string, string> = { pending: 'في انتظار الاعتماد', approved: 'معتمد', rejected: 'مرفوض' };
const today = new Date().toISOString().slice(0, 10);
const blank = { date: today, dueDate: '', title: '', party: '', ref: '', amount: '', rate: '' };
const blankLines: Line[] = [{ account: '', debit: '', credit: '' }, { account: '', debit: '', credit: '' }];
const errMsg = (e: unknown) => String((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'حصل خطأ');

export default function Finance() {
  const { type } = useParams();
  const item = type ? items[type] : undefined;
  const [rows, setRows] = useState<Row[]>([]);
  const [closed, setClosed] = useState<{ month: string }[]>([]);
  const [f, setF] = useState(blank);
  const [lines, setLines] = useState(blankLines);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [msg, setMsg] = useState('');
  const [accounts, setAccounts] = useState<{ name: string }[]>([]);
  const [lookups, setLookups] = useState<{ doctors: { id: string; name: string }[]; services: { name: string }[] }>({ doctors: [], services: [] });
  const doctorRate = type === 'doctor-rates' || type === 'doctor-exceptions';
  const period = type === 'close-period' || type === 'open-period';

  const load = () => {
    if (!type) return;
    const req = period
      ? api.get('/finance/periods').then((r) => setClosed(r.data))
      : api.get('/finance', { params: type === 'approvals' ? {} : { type: type === 'depreciation' ? 'assets' : type } }).then((r) => setRows(r.data));
    req.catch((e) => setMsg(errMsg(e)));
  };
  useEffect(() => { setRows([]); setF(blank); setLines(blankLines); setMsg(''); load(); }, [type]);

  useEffect(() => {
    if (type === 'journal') api.get('/finance/accounts').then((r) => setAccounts(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [type]);

  useEffect(() => {
    if (doctorRate) api.get('/finance/post-doctor-fees/lookups').then((r) => setLookups(r.data)).catch((e) => setMsg(errMsg(e)));
  }, [type]);

  const run = (p: Promise<unknown>) => p.then(() => { setMsg('تم'); load(); }).catch((e) => setMsg(errMsg(e)));
  const save = () => run(api.post('/finance', {
    type, date: f.date, title: f.title.trim(), party: f.party || undefined, ref: f.ref || undefined, dueDate: f.dueDate || undefined,
    amount: f.amount ? Number(f.amount) : undefined, rate: f.rate ? Number(f.rate) : undefined,
    lines: type === 'journal' ? lines.map((l) => ({ account: l.account, debit: Number(l.debit), credit: Number(l.credit) })) : undefined,
  }).then(() => { setF(blank); setLines(blankLines); }));
  const has = (k: string) => item?.f?.includes(k);
  const field = (k: keyof typeof blank, placeholder: string, kind = 'text') =>
    <input type={kind} placeholder={placeholder} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />;
  const setLine = (i: number, k: keyof Line, v: string) => setLines(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  // إهلاك القسط الثابت من تاريخ الشراء
  const depreciation = (r: Row) => Math.min(Number(r.amount ?? 0), Number(r.amount ?? 0) * Number(r.rate ?? 0) / 100 * Math.max(0, Date.now() - Date.parse(r.date)) / (365 * 86400000));

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>{type ? (item?.label ?? 'صفحة غير موجودة') : 'المالية'}</h1>
        <nav>{type && <Link to="/finance">المالية</Link>}<Link to="/">الرئيسية</Link></nav>
      </header>

      {!type && groups.map(([title, list]) => (
        <section key={title}>
          <h3>{title}</h3>
          <ul>{Object.entries(list).map(([k, v]) => (
            <li key={k}>{v.soon ? <span>{v.label} (قريباً)</span> : <Link to={v.link ?? `/finance/${k}`}>{v.label}</Link>}</li>
          ))}</ul>
        </section>
      ))}

      {msg && <p>{msg}</p>}

      {period && (
        <>
          {type === 'close-period' && (
            <p><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />{' '}
              <button disabled={!month} onClick={() => run(api.patch('/finance/periods', { month, closed: true }))}>إغلاق الفترة</button></p>
          )}
          <table><thead><tr><th>الفترات المقفولة</th><th></th></tr></thead>
            <tbody>{closed.map((p) => (
              <tr key={p.month}><td>{p.month}</td><td>{type === 'open-period' && <button onClick={() => run(api.patch('/finance/periods', { month: p.month, closed: false }))}>فتح</button>}</td></tr>
            ))}</tbody></table>
        </>
      )}

      {item?.f && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {field('date', 'التاريخ', 'date')}
          {has('p') && (doctorRate ? (
            <select value={f.party} onChange={(e) => setF({ ...f, party: e.target.value })}>
              <option value="">اختار الطبيب</option>
              {lookups.doctors.map((d) => <option key={d.id} value={d.name}>{d.name}</option>)}
            </select>
          ) : field('party', item.party ?? 'الجهة'))}
          {type === 'doctor-exceptions' ? (
            <select value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })}>
              <option value="">اختار الخدمة</option>
              {lookups.services.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
            </select>
          ) : field('title', 'البيان')}
          {has('r') && field('ref', 'رقم المستند')}
          {has('d') && <label>الاستحقاق {field('dueDate', '', 'date')}</label>}
          {has('a') && field('amount', 'المبلغ', 'number')}
          {has('n') && field('rate', type?.startsWith('asset') ? 'نسبة الإهلاك السنوية %' : 'النسبة %', 'number')}
          {type === 'journal' && lines.map((l, i) => (
            <div key={i} style={{ display: 'flex', gap: 8, width: '100%' }}>
              <select value={l.account} onChange={(e) => setLine(i, 'account', e.target.value)}>
                <option value="">اختار الحساب</option>
                {accounts.map((a) => <option key={a.name} value={a.name}>{a.name}</option>)}
              </select>
              <input type="number" placeholder="مدين" value={l.debit} onChange={(e) => setLine(i, 'debit', e.target.value)} />
              <input type="number" placeholder="دائن" value={l.credit} onChange={(e) => setLine(i, 'credit', e.target.value)} />
            </div>
          ))}
          {type === 'journal' && <button onClick={() => setLines([...lines, blankLines[0]])}>سطر جديد</button>}
          <button disabled={!f.title.trim() || !f.date} onClick={save}>حفظ</button>
        </div>
      )}

      {(item?.f || type === 'approvals') && (
        <table>
          <thead><tr><th>التاريخ</th><th>النوع</th><th>الجهة</th><th>البيان</th><th>المرجع</th><th>الاستحقاق</th><th>المبلغ</th><th>النسبة</th><th>الحالة</th><th></th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}>
              <td>{r.date}</td><td>{items[r.type]?.label}</td><td>{r.party}</td>
              <td>{r.title}{r.lines?.map((l, i) => <div key={i}>{l.account}: {l.debit ? `مدين ${l.debit}` : `دائن ${l.credit}`}</div>)}</td>
              <td>{r.ref}</td><td>{r.dueDate}</td><td>{r.amount}</td><td>{r.rate}</td><td>{STATUS[r.status]}</td>
              <td>{r.status === 'pending' && <>
                <button onClick={() => run(api.patch(`/finance/${r.id}`, { approve: true }))}>اعتماد</button>{' '}
                <button onClick={() => run(api.patch(`/finance/${r.id}`, { approve: false }))}>رفض</button>
              </>}</td>
            </tr>
          ))}</tbody>
        </table>
      )}

      {type === 'depreciation' && (
        <table>
          <thead><tr><th>الأصل</th><th>تاريخ الشراء</th><th>التكلفة</th><th>النسبة %</th><th>مجمع الإهلاك</th><th>القيمة الدفترية</th></tr></thead>
          <tbody>{rows.filter((r) => r.status === 'approved').map((r) => (
            <tr key={r.id}><td>{r.title}</td><td>{r.date}</td><td>{r.amount}</td><td>{r.rate}</td><td>{depreciation(r).toFixed(2)}</td><td>{(Number(r.amount ?? 0) - depreciation(r)).toFixed(2)}</td></tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
