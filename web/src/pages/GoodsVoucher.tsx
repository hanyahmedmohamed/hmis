import { useEffect, useState } from 'react';
import type { FormEvent, InputHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import OpeningBalance from './OpeningBalance';

interface PoLine { id: string; item: string; unit: string; bigUnit: string | null; factor: number; hasExpiry: boolean; left: number; price: string; isDrug: boolean }
interface Tier { fromCost: string; toCost: string | null; pct: string; kind: 'markup' | 'percent' }
interface Order { id: string; createdAt: string; storeId: string; store: string; supplierId: string; supplier: string; lines: PoLine[] | null }
interface Voucher { id: string; txNo: string; invoiceNo: string; status: string; attachmentName: string | null; supplier: string; store: string }
interface Row { key: number; orderLineId: string; unit: 'small' | 'big'; qty: string; expiryDate: string; batchNumber: string; unitCost: string; costType: 'unit' | 'total'; tax: string; taxType: 'value' | 'percent'; unitPrice: string; barcodeCount: string; notes: string }

const errMsg = (e: unknown) => {
  const m = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};
const today = () => new Date().toLocaleDateString('en-CA');
const num = (v: string) => Number(v) || 0;
const money = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const lineCost = (r: Row) => (r.costType === 'total' ? num(r.unitCost) : num(r.unitCost) * num(r.qty));
const lineTax = (r: Row) => (r.taxType === 'percent' ? (lineCost(r) * num(r.tax)) / 100 : num(r.tax));
const blank = (): Row => ({ key: Date.now() + Math.random(), orderLineId: '', unit: 'small', qty: '', expiryDate: '', batchNumber: '', unitCost: '', costType: 'unit', tax: '0', taxType: 'value', unitPrice: '', barcodeCount: '0', notes: '' });
const STATUS: Record<string, string> = { pending: 'مستني اعتماد الحسابات', approved: 'معتمد', rejected: 'مرفوض' };

export default function GoodsVoucher() {
  const { user } = useAuth();
  const [opening, setOpening] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [storeId, setStoreId] = useState('');
  const [stores, setStores] = useState<{ id: string; name: string }[]>([]);
  const [orderId, setOrderId] = useState('');
  const [direct, setDirect] = useState(false);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [items, setItems] = useState<PoLine[]>([]);
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [head, setHead] = useState<Record<string, string>>({ txDate: today(), invoiceNo: '', invoiceDate: '', invoiceValue: '', tax: '0', vat: '0', withholdingTax: '0', additionalAmount: '0', delegate: '', receiver: '', description: '', notes: '' });
  const [file, setFile] = useState<File | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api.get('/goods-vouchers/options').then((r) => {
    setOrders(r.data.orders); setVouchers(r.data.vouchers); setTiers(r.data.tiers); setStores(r.data.stores);
    setSuppliers(r.data.suppliers); setItems(r.data.items);
    setHead((h) => ({ ...h, receiver: h.receiver || r.data.receiver }));
  }).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, []);

  const unique = (id: 'supplierId', name: 'supplier', list: Order[]) => [...new Map(list.map((o) => [o[id], o[name]]))];
  const matching = orders.filter((o) => o.supplierId === supplierId);
  const lines = direct ? items : orders.find((o) => o.id === orderId)?.lines ?? [];
  const supplierList: [string, string][] = direct ? suppliers.map((s) => [s.id, s.name]) : unique('supplierId', 'supplier', orders);
  const ready = direct || !!orderId;
  const change = (key: number, patch: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const totalCost = rows.reduce((s, r) => s + lineCost(r), 0);
  const totalTax = rows.reduce((s, r) => s + lineTax(r), 0);
  const total = totalCost + totalTax + num(head.additionalAmount);

  // سعر الوحدة الصغرى للمستلزم حسب الشريحة
  const tierPrice = (r: Row, factor: number) => {
    const cost = (r.costType === 'total' ? num(r.unitCost) / (num(r.qty) || 1) : num(r.unitCost)) / (r.unit === 'big' ? factor : 1);
    const t = [...tiers].reverse().find((x) => cost >= Number(x.fromCost) && (x.toCost === null || cost < Number(x.toCost)));
    if (!r.unitCost || !t) return null;
    return t.kind === 'markup' ? cost * (1 + Number(t.pct) / 100) : (cost * Number(t.pct)) / 100;
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg('');
    try {
      const r = await api.post('/goods-vouchers', {
        ...head, storeId, ...(direct ? { supplierId } : { orderId }),
        ...Object.fromEntries(['invoiceValue', 'tax', 'vat', 'withholdingTax', 'additionalAmount'].map((k) => [k, num(head[k])])),
        lines: rows.map((x) => ({
          ...(direct ? { itemId: x.orderLineId } : { orderLineId: x.orderLineId }), unit: x.unit, qty: num(x.qty), unitCost: num(x.unitCost), costType: x.costType, tax: num(x.tax), taxType: x.taxType,
          expiryDate: x.expiryDate || undefined, batchNumber: x.batchNumber || undefined, unitPrice: x.unitPrice ? num(x.unitPrice) : undefined,
          barcodeCount: num(x.barcodeCount), notes: x.notes || undefined,
        })),
      });
      let note = `اتحفظ الإذن رقم ${r.data.txNo}، ومستني اعتماد الحسابات`;
      if (file) {
        const body = new FormData();
        body.append('file', file);
        await api.post(`/goods-vouchers/${r.data.id}/attachment`, body).catch((err) => { note += ` (المرفق ما اترفعش: ${errMsg(err)})`; });
      }
      setMsg(note);
      setOrderId(''); setRows([blank()]); setFile(null); setFormKey((k) => k + 1);
      setHead((h) => ({ ...h, invoiceNo: '', invoiceDate: '', invoiceValue: '', tax: '0', vat: '0', withholdingTax: '0', additionalAmount: '0', description: '', notes: '' }));
      load();
    } catch (err) { setMsg(errMsg(err)); }
    setBusy(false);
  }

  async function open(id: string) {
    const r = await api.get(`/goods-vouchers/${id}/attachment`, { responseType: 'blob' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(r.data);
    a.download = vouchers.find((v) => v.id === id)?.attachmentName ?? 'invoice';
    a.click();
  }

  const field = (label: string, control: ReactNode) => <label style={{ display: 'grid', gap: 4 }}><span>{label}</span>{control}</label>;
  const input = (key: string, label: string, props: InputHTMLAttributes<HTMLInputElement> = {}) =>
    field(`${label}${props.required ? ' *' : ''}`, <input {...props} value={head[key]} onChange={(e) => setHead({ ...head, [key]: e.target.value })} />);
  const money0: InputHTMLAttributes<HTMLInputElement> = { type: 'number', min: 0, step: '0.01', required: true };
  const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 };

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>إذن إضافة خارجي</h1>
        <Link to="/stock">المخازن</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      {user?.role === 'admin' && (
        <p>
          <button type="button" disabled={!opening} onClick={() => setOpening(false)}>إذن إضافة</button>{' '}
          <button type="button" disabled={opening} onClick={() => setOpening(true)}>رصيد افتتاحي</button>
        </p>
      )}
      {opening ? <OpeningBalance /> : <form onSubmit={save}>
        <h3>الحركة المخزنية (Transaction No. تلقائي)</h3>
        <div style={grid}>
          {field('المورد *', <select required value={supplierId} onChange={(e) => { setSupplierId(e.target.value); setOrderId(''); setRows([blank()]); }}>
            <option value="">اختار</option>{supplierList.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>)}
          {input('txDate', 'التاريخ', { type: 'date', required: true })}
          {field('المخزن *', <select required value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            <option value="">اختار</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>)}
          {field('Based on *', <select value={direct ? 'direct' : 'po'} onChange={(e) => { setDirect(e.target.value === 'direct'); setSupplierId(''); setOrderId(''); setRows([blank()]); }}><option value="po">أمر شراء</option><option value="direct">إضافة مباشرة (من غير أمر شراء)</option><option disabled>استلام أمانات (لسه)</option></select>)}
          {!direct && field('Based on No. *', <select required value={orderId} onChange={(e) => { setOrderId(e.target.value); setRows([blank()]); }}>
            <option value="">اختار</option>{matching.map((o) => <option key={o.id} value={o.id}>{o.id.slice(0, 8)} — {new Date(o.createdAt).toLocaleDateString('en-GB')}</option>)}</select>)}
          {input('invoiceNo', 'رقم الفاتورة', { required: true })}
          {input('invoiceDate', 'تاريخ الفاتورة', { type: 'date', required: true })}
          {input('invoiceValue', 'قيمة الفاتورة', money0)}
          {input('tax', 'الضريبة', money0)}
          {input('vat', 'ضريبة القيمة المضافة', money0)}
          {input('withholdingTax', 'ضريبة الخصم والتحصيل', money0)}
          {input('delegate', 'المندوب', { required: true })}
          {input('receiver', 'المستلم', { required: true })}
          {input('description', 'الوصف', { required: true })}
          {input('additionalAmount', 'Invoice Additional Amount', money0)}
          {input('notes', 'ملاحظات')}
          {field('الحالة', <input value="New" readOnly />)}
          {field('Invoice Total', <input value={`${money(total)} EGP`} readOnly />)}
          {field('Invoice / Document', <input key={formKey} type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />)}
        </div>
        {head.invoiceValue !== '' && Math.abs(num(head.invoiceValue) - total) > 0.01 && <p style={{ color: '#b45309' }}>قيمة الفاتورة مختلفة عن الإجمالي المحسوب بـ {money(num(head.invoiceValue) - total)}</p>}

        <h3>تفاصيل الحركة المخزنية</h3>
        {rows.map((r) => {
          const l = lines.find((x) => x.id === r.orderLineId);
          const text = (key: keyof Row, label: string, props: InputHTMLAttributes<HTMLInputElement> = {}) =>
            field(label, <input {...props} value={r[key]} onChange={(e) => change(r.key, { [key]: e.target.value })} />);
          const choose = (key: keyof Row, label: string, list: [string, string][]) =>
            field(label, <select value={r[key]} onChange={(e) => change(r.key, { [key]: e.target.value })}>{list.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>);
          return (
            <div key={r.key} style={{ ...grid, border: '1px solid #cbd5e1', borderRadius: 8, padding: 12, marginBottom: 8 }}>
              {field('الصنف *', <select required value={r.orderLineId} onChange={(e) => {
                const picked = lines.find((x) => x.id === e.target.value);
                change(r.key, { orderLineId: e.target.value, unit: 'small', unitCost: picked?.price ?? '', costType: 'unit' });
              }}><option value="">اختار</option>{lines.map((x) => <option key={x.id} value={x.id}>{x.item}{direct ? '' : ` (متبقي ${x.left} ${x.unit})`}</option>)}</select>)}
              {field('الوحدة *', <select value={r.unit} onChange={(e) => {
                const unit = e.target.value as Row['unit'];
                change(r.key, { unit, unitCost: l?.price ? String(Number(l.price) * (unit === 'big' ? l.factor : 1)) : r.unitCost, costType: 'unit' });
              }}><option value="small">{l?.unit ?? 'الصغرى'}</option>{l?.bigUnit && <option value="big">{l.bigUnit} (= {l.factor})</option>}</select>)}
              {text('expiryDate', `تاريخ إنتهاء الصلاحية${l?.hasExpiry ? ' *' : ''}`, { type: 'date', required: l?.hasExpiry })}
              {text('qty', 'الكمية *', { type: 'number', min: 1, step: 1, required: true })}
              {choose('costType', 'Cost Type', [['unit', 'تكلفة الوحدة'], ['total', 'إجمالي التكلفة']])}
              {text('unitCost', r.costType === 'total' ? 'إجمالي التكلفة *' : 'تكلفة الوحدة *', { type: 'number', min: 0, step: '0.01', required: true })}
              {choose('taxType', 'Tax Type', [['value', 'قيمة'], ['percent', 'نسبة %']])}
              {text('tax', 'الضريبة', { type: 'number', min: 0, step: '0.01' })}
              {l?.isDrug
                ? text('unitPrice', 'سعر البيع *', { type: 'number', min: 0.01, step: '0.01', required: true })
                : field('سعر بيع الوحدة الصغرى (من الشرائح)', <input readOnly value={l ? tierPrice(r, l.factor)?.toFixed(2) ?? 'مفيش شريحة' : ''} />)}
              {text('barcodeCount', 'No Of Barcodes', { type: 'number', min: 0, step: 1 })}
              {text('notes', 'ملاحظات')}
              <div>إجمالي التكلفة: <b>{money(lineCost(r))}</b><br />الضريبة: <b>{money(lineTax(r))}</b><br />
                {rows.length > 1 && <button type="button" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>حذف</button>}</div>
            </div>
          );
        })}
        <button type="button" disabled={!ready} onClick={() => setRows([...rows, blank()])}>إضافة صنف</button>
        <p>إجمالي التكلفة: <b>{money(totalCost)}</b> — Total Tax: <b>{money(totalTax)}</b></p>
        <button disabled={busy || !ready}>حفظ الإذن</button>
      </form>}

      <h3>آخر الأذونات</h3>
      <table style={{ width: '100%', textAlign: 'right' }}>
        <thead><tr><th>Transaction No.</th><th>المورد</th><th>المخزن</th><th>رقم الفاتورة</th><th>الحالة</th><th>المرفق</th></tr></thead>
        <tbody>
          {vouchers.map((v) => (
            <tr key={v.id}><td>{v.txNo}</td><td>{v.supplier}</td><td>{v.store}</td><td>{v.invoiceNo}</td><td>{STATUS[v.status] ?? v.status}</td>
              <td>{v.attachmentName && <button type="button" onClick={() => open(v.id).catch((e) => setMsg(errMsg(e)))}>تنزيل</button>}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
