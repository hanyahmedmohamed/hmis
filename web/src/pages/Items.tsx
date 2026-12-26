import { useEffect, useState } from 'react';
import type { FormEvent, InputHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

type Item = Record<string, string | number | boolean | null> & { id: string; code: string | null; name: string; unit: string; minQty: number; qty: number; avgCost: string; category: string | null };

const NUMS = ['minQty', 'conversionFactor', 'barcodeCopies'];
const YES_NO: [string, string][] = [['true', 'نعم'], ['false', 'لا']];
interface Cat { id: string; name: string }
interface Store { id: string; name: string }

const errMsg = (err: unknown) => {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};
const clean = (f: FormData) => {
  const o: Record<string, string | number> = {};
  f.forEach((v, k) => { if (v !== '') o[k] = ['minQty', 'qty', 'unitCost'].includes(k) ? Number(v) : String(v); });
  return o;
};

export default function Items() {
  const [items, setItems] = useState<Item[]>([]);
  const [cats, setCats] = useState<Cat[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [msg, setMsg] = useState('');
  const [editing, setEditing] = useState<Item | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [opts, setOpts] = useState<{ financial: string[]; pricing: string[]; units: string[]; manufacturers: string[]; suppliers: Cat[] }>({ financial: [], pricing: [], units: [], manufacturers: [], suppliers: [] });

  const load = () => {
    api.get('/items/form-options').then((r) => setOpts(r.data)).catch((e) => setMsg(errMsg(e)));
    api.get('/items', { params: { all: 1 } }).then((r) => setItems(r.data)).catch((e) => setMsg(errMsg(e)));
    api.get('/items/categories').then((r) => setCats(r.data)).catch(() => undefined);
    api.get('/stores').then((r) => setStores(r.data)).catch(() => undefined);
  };
  useEffect(() => { load(); }, []);

  async function send(e: FormEvent<HTMLFormElement>, url: string) {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      await api.post(url, clean(new FormData(form)));
      form.reset();
      setMsg('تم الحفظ');
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body: Record<string, string | number | boolean> = {};
    new FormData(e.currentTarget).forEach((v, k) => {
      if (v === '') return;
      body[k] = v === 'true' ? true : v === 'false' ? false : NUMS.includes(k) ? Number(v) : String(v);
    });
    try {
      if (editing) await api.put(`/items/${editing.id}`, body);
      else await api.post('/items', body);
      setMsg('تم الحفظ');
      setEditing(null);
      setFormKey((k) => k + 1);
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  const val = (name: string, fallback = '') => String(editing?.[name] ?? fallback);
  const field = (label: string, control: ReactNode, required = false) => (
    <label style={{ display: 'grid', gap: 4 }}>
      <span>{label}{required && <b style={{ color: '#dc2626' }}> *</b>}</span>
      {control}
    </label>
  );
  const text = (name: string, label: string, required = false, extra: InputHTMLAttributes<HTMLInputElement> = {}) =>
    field(label, <input name={name} defaultValue={val(name)} required={required} {...extra} />, required);
  const select = (name: string, label: string, list: [string, string][], required = false, fallback = '') =>
    field(label, (
      <select name={name} defaultValue={val(name, fallback)} required={required} key={`${name}-${list.length}`}>
        <option value="">اختار</option>
        {list.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    ), required);
  const pairs = (list: string[]): [string, string][] => list.map((v) => [v, v]);
  const area = (name: string, label: string) => field(label, <textarea name={name} rows={2} defaultValue={val(name)} />);
  const active = items.filter((i) => i.isActive);

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>الأصناف</h1>
        <Link to="/">الرئيسية</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      <p><Link to="/items-import">استيراد أصناف من إكسل</Link></p>

      <h3>تصنيف جديد</h3>
      <form onSubmit={(e) => send(e, '/items/categories')}>
        <input name="name" placeholder="اسم التصنيف" required />
        <button>إضافة</button>
      </form>

      <h3>{editing ? `تعديل: ${editing.name}` : 'صنف جديد'}</h3>
      <form key={`${editing?.id ?? 'new'}-${formKey}`} onSubmit={save}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
        {text('nameEn', 'الاسم بالإنجليزية', true, { dir: 'ltr' })}
        {text('name', 'الاسم بالعربية', true)}
        {text('barcode', 'الباركود')}
        {select('financialCategory', 'التصنيف المالي', opts.financial.map((c) => [c, c]), true)}
        {select('categoryId', 'التصنيف', cats.map((c) => [c.id, c.name]), true)}
        {select('pricingCategory', 'تصنيف التسعير', pairs(opts.pricing))}
        {select('excluded', 'مستثني', YES_NO, false, 'false')}
        {text('code', 'الكود', true, { dir: 'ltr' })}
        {select('hasExpiry', 'هل له تاريخ انتهاء صلاحية', YES_NO, true)}
        {select('isStock', 'هل هو صنف جردي', YES_NO, true)}
        {select('isPrescription', 'هل هو وصفة طبية', YES_NO, true)}
        {select('isActive', 'نشط', YES_NO, true, 'true')}
        {select('manufacturer', 'المُصنع', pairs(opts.manufacturers))}
        {select('supplierId', 'المورد', opts.suppliers.map((c) => [c.id, c.name]))}
        {select('bigUnit', 'الوحدة الكبرى', pairs(opts.units), true)}
        {select('unit', 'الوحدة الصغرى', pairs(opts.units), true)}
        {text('conversionFactor', 'معامل التحويل', true, { type: 'number', min: 1, defaultValue: val('conversionFactor', '1') })}
        {select('itemType', 'النوع', [['drug', 'دواء'], ['supply', 'مستلزم'], ['other', 'صنف آخر']], true)}
        {text('minQty', 'حد الطلب', false, { type: 'number', min: 0 })}
        {select('printBarcode', 'طباعة الباركود أثناء الاستلام', YES_NO, false, 'false')}
        {text('barcodeCopies', 'عدد نسخ الباركود', false, { type: 'number', min: 0 })}
        {area('description', 'الوصف')}
        {area('notes', 'ملاحظات')}
        {area('sideEffects', 'الآثار الجانبية')}
        <div style={{ gridColumn: '1 / -1' }}>
          <button>{editing ? 'حفظ التعديل' : 'إضافة'}</button>
          {editing && <button type="button" onClick={() => setEditing(null)}>إلغاء</button>}
        </div>
      </form>

      <h3>إضافة رصيد لمخزن</h3>
      <form onSubmit={(e) => send(e, '/items/add-stock')}>
        <select name="storeId" required><option value="">المخزن</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select name="itemId" required><option value="">الصنف</option>{active.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select>
        <input name="qty" type="number" min={1} placeholder="الكمية" required />
        <input name="unitCost" type="number" min={0} step="0.01" placeholder="التكلفة" required />
        <input name="batchNumber" placeholder="رقم الدفعة" />
        <input name="expiryDate" type="date" />
        <button>إضافة الرصيد</button>
      </form>

      <h3>كل الأصناف</h3>
      <table style={{ width: '100%', textAlign: 'right' }}>
        <thead><tr><th>الكود</th><th>الصنف</th><th>التصنيف</th><th>الوحدة</th><th>الرصيد الكلي</th><th>حد الطلب</th><th>متوسط التكلفة</th><th></th></tr></thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.id} style={{ color: i.qty <= i.minQty ? '#dc2626' : undefined }}>
              <td>{i.code}</td><td>{i.name}</td><td>{i.category}</td><td>{i.unit}</td><td>{i.qty}</td><td>{i.minQty}</td><td>{i.avgCost}</td>
              <td><button onClick={() => { setEditing(i); window.scrollTo(0, 0); }}>تعديل</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}