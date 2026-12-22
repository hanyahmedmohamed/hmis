import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Order { id: string; item: string; supplier: string; qty: number; unitCost: string; status: string; drugId: string | null }
interface Named { id: string; name: string }
interface Data { items: Named[]; drugs: Named[]; suppliers: { id: string; name: string; balance: string }[]; orders: Order[] }
const names: Record<string, string> = { pending: 'في انتظار الاعتماد', approved: 'معتمد', received: 'تم الاستلام' };

export default function Purchases() {
  const { can } = useAuth();
  const [data, setData] = useState<Data>({ items: [], drugs: [], suppliers: [], orders: [] });
  const [kind, setKind] = useState('drug');
  const [msg, setMsg] = useState('');
  const load = () => api.get('/purchases').then((r) => setData(r.data)).catch(() => setMsg('تعذّر التحميل'));
  useEffect(() => { load(); }, []);

  async function act(fn: () => Promise<unknown>) {
    setMsg('');
    try {
      await fn();
      setMsg('تم');
      await load();
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      setMsg(Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ'));
    }
  }

  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    act(async () => {
      await api.post('/purchases', {
        supplierId: f.get('supplierId'), kind, targetId: f.get('targetId'),
        qty: Number(f.get('qty')), unitCost: Number(f.get('unitCost')),
      });
      form.reset();
    });
  }

  function receive(o: Order) {
    const body: Record<string, string | number> = {};
    if (o.drugId) {
      const batchNumber = prompt('رقم الدفعة');
      if (!batchNumber) return;
      const expiryDate = prompt('تاريخ الصلاحية (YYYY-MM-DD)');
      if (!expiryDate) return;
      body.batchNumber = batchNumber;
      body.expiryDate = expiryDate;
    }
    const price = prompt('سعر البيع للوحدة');
    if (price === null || price.trim() === '' || Number.isNaN(Number(price))) return;
    body.salePrice = Number(price);
    act(() => api.patch(`/purchases/${o.id}/receive`, body));
  }

  function pay(supplierId: string) {
    const amount = Number(prompt('المبلغ المدفوع'));
    if (amount > 0) act(() => api.post('/purchases/payments', { supplierId, amount }));
  }

  const targets = kind === 'drug' ? data.drugs : data.items;

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>أوامر الشراء</h1>
        <Link to="/">الرئيسية</Link>
      </header>
      <p>{msg}</p>
      {can('inventory.manage') && (
        <form onSubmit={create}>
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="drug">دواء</option>
            <option value="item">مستلزم</option>
          </select>
          <select name="targetId" required key={kind}><option value="">الصنف</option>{targets.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
          <select name="supplierId" required><option value="">المورد</option>{data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <input name="qty" type="number" min={1} placeholder="الكمية" required />
          <input name="unitCost" type="number" min={0} step="0.01" placeholder="سعر الشراء للوحدة" required />
          <button>أمر شراء</button>
        </form>
      )}
      <table style={{ width: '100%', textAlign: 'right' }}>
        <thead><tr><th>المورد</th><th>الصنف</th><th>النوع</th><th>الكمية</th><th>الإجمالي</th><th>الحالة</th><th></th></tr></thead>
        <tbody>
          {data.orders.map((o) => (
            <tr key={o.id}>
              <td>{o.supplier}</td><td>{o.item}</td><td>{o.drugId ? 'دواء' : 'مستلزم'}</td><td>{o.qty}</td>
              <td>{(o.qty * Number(o.unitCost)).toFixed(2)}</td><td>{names[o.status]}</td>
              <td>
                {o.status === 'pending' && can('purchase.approve') && <button onClick={() => act(() => api.patch(`/purchases/${o.id}/approve`))}>اعتماد</button>}
                {o.status === 'approved' && can('inventory.manage') && <button onClick={() => receive(o)}>استلام وتسعير</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>حسابات الموردين</h3>
      {data.suppliers.map((s) => (
        <p key={s.id}>{s.name}: مستحق {Number(s.balance).toFixed(2)}{' '}
          {can('purchase.approve') && Number(s.balance) > 0 && <button onClick={() => pay(s.id)}>سداد</button>}
        </p>
      ))}
    </div>
  );
}
