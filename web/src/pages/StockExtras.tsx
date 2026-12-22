import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Row { id: string; qty: number; item?: string; fullName?: string; mrn?: string; name?: string; unit?: string; minQty?: number }
const errMsg = (e: unknown) => String((e as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'حصل خطأ');

function Page({ title, url, children }: { title: string; url: string; children: (rows: Row[], reload: () => void, say: (m: string) => void) => React.ReactNode }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState('');
  const load = () => { api.get(url).then((r) => setRows(r.data)).catch((e) => setMsg(errMsg(e))); };
  useEffect(load, [url]);
  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>{title}</h1><Link to="/stock">المخازن</Link></header>
      {msg && <p>{msg}</p>}
      {rows.length === 0 ? <p>مفيش بيانات</p> : children(rows, load, setMsg)}
    </div>
  );
}

export function PatientReturns() {
  const [qty, setQty] = useState<Record<string, number>>({});
  return (
    <Page title="مرتجعات المرضى الداخلي" url="/stock-extras/returnable">
      {(rows, reload, say) => (
        <table style={{ width: '100%' }}>
          <thead><tr><th>المريض</th><th>الصنف</th><th>ينفع يرتجع</th><th>الكمية</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.fullName} ({r.mrn})</td><td>{r.item}</td><td>{r.qty}</td>
                <td><input type="number" min={1} max={r.qty} value={qty[r.id] ?? ''} onChange={(e) => setQty({ ...qty, [r.id]: Number(e.target.value) })} style={{ width: 70 }} /></td>
                <td><button disabled={!qty[r.id]} onClick={async () => {
                  try {
                    await api.post('/stock-extras/patient-return', { lineId: r.id, qty: qty[r.id] });
                    say('تم الارتجاع'); setQty({}); reload();
                  } catch (e) { say(errMsg(e)); }
                }}>ارتجاع</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Page>
  );
}

export function SuggestedPurchases() {
  return (
    <Page title="طلبات شراء مقترحة" url="/stock-extras/suggested">
      {(rows) => (
        <>
          <p>الأصناف اللي رصيدها الكلي وصل لحد الطلب. اعمل الطلب من <Link to="/purchase-requests">طلبات الشراء</Link>.</p>
          <table style={{ width: '100%' }}>
            <thead><tr><th>الصنف</th><th>الوحدة</th><th>الرصيد</th><th>حد الطلب</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id}><td>{r.name}</td><td>{r.unit}</td><td>{r.qty}</td><td>{r.minQty}</td></tr>)}</tbody>
          </table>
        </>
      )}
    </Page>
  );
}
