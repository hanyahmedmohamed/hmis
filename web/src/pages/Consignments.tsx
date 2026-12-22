import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

type Opt = { id: string; name: string };
type Line = { id: string; docNo: string; supplier: string; store: string; item: string; qty: number; returnedQty: number; remaining: number; unitCost: string };
type Data = { stores: Opt[]; suppliers: Opt[]; items: Opt[]; lines: Line[] };
const empty = { supplierId: '', storeId: '', itemId: '', qty: '', unitCost: '', docNo: '', batchNumber: '', expiryDate: '' };
const errMsg = (e: unknown) => String((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'حصل خطأ');

export default function Consignments() {
  const [data, setData] = useState<Data>({ stores: [], suppliers: [], items: [], lines: [] });
  const [f, setF] = useState(empty);
  const [back, setBack] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const load = () => { api.get('/consignments').then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e))); };
  useEffect(load, []);
  const send = async (url: string, body: object, done: () => void) => {
    try { await api.post(url, body); setMsg('تم'); done(); load(); } catch (e) { setMsg(errMsg(e)); }
  };
  const select = (k: 'supplierId' | 'storeId' | 'itemId', label: string, list: Opt[]) => (
    <select value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>
      <option value="">{label}</option>
      {list.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  );
  const input = (k: 'qty' | 'unitCost' | 'docNo' | 'batchNumber' | 'expiryDate', label: string, type = 'text') => (
    <label>{label} <input type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  );
  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>الأمانات (استلام ومرتجعات)</h1><Link to="/stock">المخازن</Link></header>
      {msg && <p>{msg}</p>}
      <h3>استلام أمانة</h3>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {select('supplierId', 'المورد', data.suppliers)}
        {select('storeId', 'المخزن', data.stores)}
        {select('itemId', 'الصنف', data.items)}
        {input('docNo', 'رقم الإذن')}
        {input('qty', 'الكمية', 'number')}
        {input('unitCost', 'سعر الوحدة', 'number')}
        {input('batchNumber', 'التشغيلة')}
        {input('expiryDate', 'الصلاحية', 'date')}
        <button disabled={!f.supplierId || !f.storeId || !f.itemId || !f.docNo || !f.qty || !f.unitCost}
          onClick={() => send('/consignments', { ...f, qty: Number(f.qty), unitCost: Number(f.unitCost), batchNumber: f.batchNumber || undefined, expiryDate: f.expiryDate || undefined }, () => setF(empty))}>استلام</button>
      </div>
      <h3>الأمانات الحالية</h3>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%' }}>
          <thead><tr><th>الإذن</th><th>المورد</th><th>المخزن</th><th>الصنف</th><th>مستلم</th><th>مرتجع</th><th>متبقي</th><th>مستهلك</th><th>قيمة المستهلك</th><th>ارتجاع للمورد</th></tr></thead>
          <tbody>
            {data.lines.map((l) => {
              const used = l.qty - l.returnedQty - l.remaining;
              return (
                <tr key={l.id}>
                  <td>{l.docNo}</td><td>{l.supplier}</td><td>{l.store}</td><td>{l.item}</td><td>{l.qty}</td><td>{l.returnedQty}</td><td>{l.remaining}</td><td>{used}</td>
                  <td>{(used * Number(l.unitCost)).toFixed(2)}</td>
                  <td>
                    <input type="number" min={1} value={back[l.id] ?? ''} onChange={(e) => setBack({ ...back, [l.id]: e.target.value })} style={{ width: 70 }} />
                    <button disabled={!back[l.id]} onClick={() => send('/consignments/return', { lineId: l.id, qty: Number(back[l.id]) }, () => setBack({}))}>ارتجاع</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
