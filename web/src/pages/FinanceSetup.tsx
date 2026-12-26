import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Row { id: string; code: string; name: string; type: string | null; rate: string | null; account: string | null }
interface Opt { id: string; name: string }
const errMsg = (e: unknown) => String((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'حصل خطأ');
const PAGES = {
  accounts: { title: 'دليل الحسابات', types: ['أصول', 'خصوم', 'حقوق ملكية', 'إيرادات', 'مصروفات'], account: 'الحساب الرئيسي', rate: false },
  'cost-centers': { title: 'مراكز التكلفة', types: null, account: null, rate: false },
  banks: { title: 'البنوك', types: null, account: 'حساب البنك في الدليل', rate: false },
  'eta-codes': { title: 'أكواد الخدمات - الفاتورة الإلكترونية', types: ['EGS', 'GS1'], account: null, rate: false },
  deductions: { title: 'حسابات الاستقطاعات', types: null, account: 'الحساب', rate: true },
  'expense-accounts': { title: 'حسابات المصروفات', types: null, account: 'الحساب', rate: false },
};

export default function FinanceSetup({ kind }: { kind: keyof typeof PAGES }) {
  const page = PAGES[kind];
  const eta = kind === 'eta-codes';
  const [data, setData] = useState<{ rows: Row[]; accounts: Opt[]; services: Opt[] }>({ rows: [], accounts: [], services: [] });
  const [msg, setMsg] = useState('');
  const load = () => { api.get(`/fin-setup/${kind}`).then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e))); };
  useEffect(load, [kind]);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const body: Record<string, unknown> = Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== ''));
    if (body.rate !== undefined) body.rate = Number(body.rate);
    try { await api.post(`/fin-setup/${kind}`, body); form.reset(); setMsg('تم الحفظ'); load(); } catch (x) { setMsg(errMsg(x)); }
  }
  async function remove(id: string) {
    if (!window.confirm('حذف؟')) return;
    try { await api.post(`/fin-setup/${kind}/${id}/delete`); load(); } catch (x) { setMsg(errMsg(x)); }
  }
  const select = (name: string, label: string, list: Opt[], required = false) => (
    <select name={name} required={required} defaultValue=""><option value="">{label}</option>{list.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
  );

  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>{page.title}</h1><Link to="/">الرئيسية</Link></header>
      {msg && <p>{msg}</p>}
      <form onSubmit={add}>
        {eta && select('serviceId', 'الخدمة', data.services, true)}{' '}
        <input name="code" placeholder={eta ? 'كود الصنف في المنظومة' : 'الكود'} required />{' '}
        {!eta && <input name="name" placeholder="الاسم" required />}{' '}
        {page.types && <select name="type" required defaultValue=""><option value="" disabled>النوع</option>{page.types.map((t) => <option key={t}>{t}</option>)}</select>}{' '}
        {page.rate && <input name="rate" type="number" min="0" max="100" step="0.01" placeholder="النسبة %" required />}{' '}
        {page.account && select('accountId', page.account, data.accounts)}{' '}
        <button type="submit">حفظ</button>
      </form>
      <table style={{ width: '100%' }}>
        <thead><tr><th>الكود</th><th>الاسم</th>{page.types && <th>النوع</th>}{page.rate && <th>النسبة</th>}{page.account && <th>{page.account}</th>}<th></th></tr></thead>
        <tbody>{data.rows.map((r) => (
          <tr key={r.id}><td>{r.code}</td><td>{r.name}</td>{page.types && <td>{r.type}</td>}{page.rate && <td>{r.rate}%</td>}{page.account && <td>{r.account ?? '-'}</td>}
            <td><button onClick={() => remove(r.id)}>حذف</button></td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
