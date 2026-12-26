import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import MoreStockReports from './MoreStockReports';

interface Opt { id: string; name: string }
type Tab = 'card' | 'balances' | 'expiry' | 'consumption' | 'more';
type Row = Record<string, string | number | boolean | null>;

const TYPE: Record<string, string> = {
  opening: 'رصيد افتتاحي', custody_out: 'تسليم عهدة', custody_return: 'ارتجاع عهدة', receipt: 'استلام', issue: 'صرف', transfer_in: 'تحويل وارد', transfer_out: 'تحويل صادر',
  return_in: 'مرتجع وارد', return_out: 'مرتجع لمورد', adjust: 'تسوية',
};
const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function StockReports() {
  const [tab, setTab] = useState<Tab>('balances');
  const [stores, setStores] = useState<Opt[]>([]);
  const [items, setItems] = useState<Opt[]>([]);
  const [storeId, setStoreId] = useState('');
  const [itemId, setItemId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [days, setDays] = useState('90');
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.get('/stores').then((r) => { setStores(r.data); if (r.data.length) setStoreId(r.data[0].id); }).catch((e) => setMsg(errMsg(e)));
    api.get('/stock-reports/options').then((r) => setItems(r.data)).catch(() => undefined);
  }, []);

  async function run() {
    setMsg(''); setRows([]);
    const p: Record<string, string> = {};
    if (from) p.from = from;
    if (to) p.to = to;
    try {
      if (tab === 'card') {
        if (!storeId || !itemId) return setMsg('اختار المخزن والصنف');
        setRows((await api.get('/stock-reports/card', { params: { ...p, storeId, itemId } })).data);
      } else if (tab === 'balances') {
        setRows((await api.get('/stock-reports/balances', { params: { storeId } })).data);
      } else if (tab === 'expiry') {
        setRows((await api.get('/stock-reports/expiry', { params: { storeId, days } })).data);
      } else {
        setRows((await api.get('/stock-reports/consumption', { params: p })).data);
      }
    } catch (err) { setMsg(errMsg(err)); }
  }

  const needStore = tab !== 'consumption';
  const total = tab === 'balances' ? rows.reduce((s, r) => s + Number(r.value ?? 0), 0) : tab === 'consumption' ? rows.reduce((s, r) => s + Number(r.value ?? 0), 0) : null;

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>تقارير المخازن</h1>
        <Link to="/stock">القايمة</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      <div style={{ marginBottom: 8 }}>
        {([['balances', 'أرصدة المخزن'], ['card', 'كارت الصنف'], ['expiry', 'الصلاحية'], ['consumption', 'استهلاك الإدارات'], ['more', 'تقارير إضافية']] as [Tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => { setTab(k); setRows([]); }} style={{ marginLeft: 6, fontWeight: tab === k ? 'bold' : 'normal' }}>{l}</button>
        ))}
      </div>

      {tab === 'more' ? <MoreStockReports stores={stores} /> : (<>
      <div>
        {needStore && (
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}{' '}
        {tab === 'card' && (
          <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
            <option value="">الصنف</option>
            {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        )}{' '}
        {(tab === 'card' || tab === 'consumption') && (
          <>من <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /> إلى <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></>
        )}
        {tab === 'expiry' && <>خلال <input type="number" min={0} style={{ width: 70 }} value={days} onChange={(e) => setDays(e.target.value)} /> يوم</>}{' '}
        <button onClick={run}>عرض</button>
      </div>

      <table style={{ width: '100%', textAlign: 'right', marginTop: 12 }}>
        {tab === 'balances' && (
          <>
            <thead><tr><th>الكود</th><th>الصنف</th><th>الوحدة</th><th>الرصيد</th><th>حد الطلب</th><th>متوسط التكلفة</th><th>القيمة</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i} style={{ color: Number(r.qty) <= Number(r.minQty) ? '#dc2626' : undefined }}>
                <td>{r.code}</td><td>{r.name}</td><td>{r.unit}</td><td>{r.qty}</td><td>{r.minQty}</td><td>{r.avgCost}</td><td>{r.value}</td>
              </tr>
            ))}</tbody>
          </>
        )}
        {tab === 'card' && (
          <>
            <thead><tr><th>التاريخ</th><th>النوع</th><th>الكمية</th><th>الرصيد بعدها</th><th>الدفعة</th><th>التكلفة</th><th>بواسطة</th><th>ملاحظة</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i}>
                <td>{new Date(String(r.createdAt)).toLocaleString('ar-EG')}</td><td>{TYPE[String(r.type)] ?? r.type}</td>
                <td style={{ color: Number(r.qty) < 0 ? '#dc2626' : '#16a34a' }}>{r.qty}</td><td>{r.balance}</td>
                <td>{r.batchNumber}</td><td>{r.unitCost}</td><td>{r.byUser}</td><td>{r.note}</td>
              </tr>
            ))}</tbody>
          </>
        )}
        {tab === 'expiry' && (
          <>
            <thead><tr><th>الصنف</th><th>الكود</th><th>الدفعة</th><th>الصلاحية</th><th>المتبقي (يوم)</th><th>الكمية</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i} style={{ color: r.expired ? '#dc2626' : undefined }}>
                <td>{r.name}</td><td>{r.code}</td><td>{r.batchNumber}</td><td>{r.expiryDate}</td><td>{r.expired ? 'منتهي' : r.daysLeft}</td><td>{r.qty}</td>
              </tr>
            ))}</tbody>
          </>
        )}
        {tab === 'consumption' && (
          <>
            <thead><tr><th>الإدارة</th><th>الصنف</th><th>الوحدة</th><th>الكمية</th><th>القيمة (بمتوسط التكلفة الحالي)</th></tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={i}><td>{r.department}</td><td>{r.item}</td><td>{r.unit}</td><td>{r.qty}</td><td>{r.value}</td></tr>
            ))}</tbody>
          </>
        )}
      </table>
      {total !== null && rows.length > 0 && <p><b>إجمالي القيمة: {total.toFixed(2)}</b></p>}
      </>)}
    </div>
  );
}