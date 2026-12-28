import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Move { id: string; item: string; type: string; qty: number; unitCost: string | null; supplier: string | null; department: string | null; createdAt: string }
interface Data { moves: Move[] }

export default function Inventory() {
  const [data, setData] = useState<Data>({ moves: [] });
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.get('/inventory').then((r) => setData(r.data)).catch(() => setMsg('تعذّر التحميل'));
  }, []);

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>سجل حركات المخزن السابقة</h1>
        <Link to="/stock">المخازن</Link>
      </header>
      <p>{msg}</p>

      <h3>آخر 100 حركة (للعرض فقط)</h3>
      <table style={{ width: '100%', textAlign: 'right' }}>
        <thead><tr><th>التاريخ</th><th>النوع</th><th>الصنف</th><th>الكمية</th><th>المورد / القسم</th><th>سعر الوحدة</th></tr></thead>
        <tbody>
          {data.moves.map((m) => (
            <tr key={m.id}>
              <td>{new Date(m.createdAt).toLocaleDateString('ar-EG')}</td>
              <td>{m.type === 'in' ? 'توريد' : 'صرف'}</td>
              <td>{m.item}</td><td>{m.qty}</td><td>{m.supplier ?? m.department}</td><td>{m.unitCost}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
