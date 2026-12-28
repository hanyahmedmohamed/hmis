import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Sup { id: string; name: string; invoiced: string; paid: string; balance: string }
interface Inv { id: string; invoiceNo: string; invoiceDate: string; total: string; paid: string }
interface Pay { id: string; amount: string; byUser: string; note: string | null; createdAt: string; invoiceNo: string | null }

interface Old { id: string; date: string; item: string; total: string }

const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function SupplierAccounts() {
  const [sups, setSups] = useState<Sup[]>([]);
  const [sel, setSel] = useState<Sup | null>(null);
  const [invs, setInvs] = useState<Inv[]>([]);
  const [pays, setPays] = useState<Pay[]>([]);
  const [olds, setOlds] = useState<Old[]>([]);
  const [receiptId, setReceiptId] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');

  const loadSups = () => api.get('/supplier-accounts').then((r) => setSups(r.data)).catch((e) => setMsg(errMsg(e)));
  const loadStatement = (id: string) =>
    api.get(`/supplier-accounts/${id}/statement`).then((r) => { setInvs(r.data.invoices); setPays(r.data.payments); setOlds(r.data.oldOrders); }).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { loadSups(); }, []);

  function open(s: Sup) { setSel(s); setReceiptId(''); setAmount(''); setNote(''); loadStatement(s.id); }

  async function pay() {
    if (!sel) return;
    const n = Number(amount);
    if (!(n > 0)) return setMsg('اكتب مبلغ صحيح');
    try {
      await api.post('/supplier-accounts/payments', { supplierId: sel.id, amount: n, receiptId: receiptId || undefined, note: note || undefined });
      setMsg('تم تسجيل الدفعة');
      setAmount(''); setNote('');
      await loadSups();
      const fresh = (await api.get('/supplier-accounts')).data as Sup[];
      setSel(fresh.find((x) => x.id === sel.id) ?? null);
      loadStatement(sel.id);
    } catch (err) { setMsg(errMsg(err)); }
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>حسابات الموردين</h1>
        <Link to="/stock">القايمة</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>
      <table style={{ width: '100%', textAlign: 'right' }}>
        <thead><tr><th>المورد</th><th>إجمالي الفواتير</th><th>المدفوع</th><th>المستحق</th><th></th></tr></thead>
        <tbody>
          {sups.map((s) => (
            <tr key={s.id}>
              <td>{s.name}</td><td>{s.invoiced}</td><td>{s.paid}</td>
              <td style={{ color: Number(s.balance) > 0 ? '#dc2626' : undefined }}>{s.balance}</td>
              <td><button onClick={() => open(s)}>كشف حساب</button></td>
            </tr>
          ))}
        </tbody>
      </table>

      {sel && (
        <div style={{ border: '1px solid #ccc', borderRadius: 6, padding: 12, marginTop: 16 }}>
          <h3>{sel.name} — المستحق: {sel.balance}</h3>
          <h4>الفواتير المعتمدة</h4>
          <table style={{ width: '100%', textAlign: 'right' }}>
            <thead><tr><th>رقم الفاتورة</th><th>التاريخ</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th></tr></thead>
            <tbody>
              {invs.map((i) => (
                <tr key={i.id}><td>{i.invoiceNo}</td><td>{i.invoiceDate}</td><td>{i.total}</td><td>{i.paid}</td><td>{(Number(i.total) - Number(i.paid)).toFixed(2)}</td></tr>
              ))}
            </tbody>
          </table>

          {olds.length > 0 && (
            <>
              <h4>أوامر الشراء السابقة المستلمة (السداد دفعة عامة)</h4>
              <table style={{ width: '100%', textAlign: 'right' }}>
                <thead><tr><th>التاريخ</th><th>الصنف</th><th>الإجمالي</th></tr></thead>
                <tbody>
                  {olds.map((o) => <tr key={o.id}><td>{o.date}</td><td>{o.item}</td><td>{o.total}</td></tr>)}
                </tbody>
              </table>
            </>
          )}

          <h4>دفعة جديدة</h4>
          <select value={receiptId} onChange={(e) => setReceiptId(e.target.value)}>
            <option value="">دفعة عامة على الحساب</option>
            {invs.filter((i) => Number(i.total) - Number(i.paid) > 0).map((i) => <option key={i.id} value={i.id}>فاتورة {i.invoiceNo}</option>)}
          </select>{' '}
          <input type="number" min={0} step="0.01" placeholder="المبلغ" value={amount} onChange={(e) => setAmount(e.target.value)} />{' '}
          <input placeholder="ملاحظة" value={note} onChange={(e) => setNote(e.target.value)} />{' '}
          <button onClick={pay}>تسجيل الدفعة</button>

          <h4>الدفعات</h4>
          <table style={{ width: '100%', textAlign: 'right' }}>
            <thead><tr><th>التاريخ</th><th>المبلغ</th><th>الفاتورة</th><th>بواسطة</th><th>ملاحظة</th></tr></thead>
            <tbody>
              {pays.map((p) => (
                <tr key={p.id}><td>{new Date(p.createdAt).toLocaleDateString('ar-EG')}</td><td>{p.amount}</td><td>{p.invoiceNo ?? 'عامة'}</td><td>{p.byUser}</td><td>{p.note}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}