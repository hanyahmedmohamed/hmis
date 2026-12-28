import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Order { id: string; item: string; supplier: string; qty: number; unitCost: string; status: string; drugId: string | null }
interface Data { orders: Order[] }
const names: Record<string, string> = { pending: 'في انتظار الاعتماد', approved: 'معتمد', received: 'تم الاستلام' };

export default function Purchases() {
  const { can } = useAuth();
  const [data, setData] = useState<Data>({ orders: [] });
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

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>أوامر الشراء السابقة</h1>
        <Link to="/stock">المخازن</Link>
      </header>
      <p>{msg}</p>
      <p>الأوامر الجديدة من «طلبات الشراء والاعتماد»، والدفعات من «حسابات الموردين».</p>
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
    </div>
  );
}
