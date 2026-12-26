import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

const errMsg = (e: unknown) => {
  const m = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};
const formBody = (form: HTMLFormElement, numbers: string[] = []) =>
  Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== '').map(([k, v]) => [k, numbers.includes(k) ? Number(v) : String(v)]));

interface Opt { id: string; name: string }

function useData<T>(url: string, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [msg, setMsg] = useState('');
  const load = () => { api.get(url).then((r) => setData(r.data)).catch((e) => setMsg(errMsg(e))); };
  useEffect(load, [url]);
  const run = async (request: () => Promise<unknown>, form?: HTMLFormElement) => {
    try { await request(); form?.reset(); setMsg('تم الحفظ'); load(); } catch (e) { setMsg(errMsg(e)); }
  };
  return { data, msg, run };
}

const Page = ({ title, msg, children }: { title: string; msg: string; children: ReactNode }) => (
  <div className="page" dir="rtl">
    <header className="page-top">
      <h1>{title}</h1>
      <Link to="/stock">المخازن</Link>
    </header>
    <p style={{ color: '#2563eb' }}>{msg}</p>
    {children}
  </div>
);
const Select = ({ name, label, list }: { name: string; label: string; list: Opt[] }) => (
  <select name={name} required>
    <option value="">{label}</option>
    {list.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
  </select>
);
const Table = ({ head, children }: { head: string[]; children: ReactNode }) => (
  <table style={{ width: '100%', textAlign: 'right' }}>
    <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table>
);

const LISTS = {
  financial: { title: 'الفئات المالية للأصناف', url: '/item-setup/lists/financial' },
  categories: { title: 'فئات الأصناف', url: '/item-setup/categories' },
  pricing: { title: 'فئات التسعير للأصناف', url: '/item-setup/lists/pricing' },
  unit: { title: 'وحدات الأصناف', url: '/item-setup/lists/unit' },
  manufacturer: { title: 'الشركات المُصنعة', url: '/item-setup/lists/manufacturer' },
};

export function NameList({ kind }: { kind: keyof typeof LISTS }) {
  const { title, url } = LISTS[kind];
  const { data, msg, run } = useData<(Opt & { count: number })[]>(url, []);
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    run(() => api.post(url, formBody(form)), form);
  };
  const rename = (r: Opt) => {
    const name = window.prompt('الاسم الجديد', r.name);
    if (name?.trim()) run(() => api.put(`${url}/${r.id}`, { name }));
  };
  return (
    <Page title={title} msg={msg}>
      <form onSubmit={add}>
        <input name="name" placeholder="الاسم" required />
        <button>إضافة</button>
      </form>
      <Table head={['الاسم', 'عدد الأصناف', '']}>
        {data.map((r) => (
          <tr key={r.id}>
            <td>{r.name}</td><td>{r.count}</td>
            <td>
              <button onClick={() => rename(r)}>تعديل</button>
              <button onClick={() => window.confirm(`حذف ${r.name}؟`) && run(() => api.post(`${url}/${r.id}/delete`))}>حذف</button>
            </td>
          </tr>
        ))}
      </Table>
    </Page>
  );
}

interface SupplierRow { itemId: string; supplierId: string; code: string | null; item: string; unit: string; itemType: string | null; avgCost: string; supplier: string; purchasePrice: string | null; lastPrice: string | null }

// view = items: الأدوية / الأصناف الموردة ، view = prices: أسعار الشراء
export function SupplierItems({ view }: { view: 'items' | 'prices' }) {
  const prices = view === 'prices';
  const url = prices ? '/item-setup/purchase-prices' : '/item-setup/supplier-items';
  const { data, msg, run } = useData<{ rows: SupplierRow[]; items: (Opt & { itemType: string | null })[]; suppliers: Opt[] }>(url, { rows: [], items: [], suppliers: [] });
  const [supplierId, setSupplierId] = useState('');
  const [drugsOnly, setDrugsOnly] = useState(false);
  const items = data.items.filter((i) => !drugsOnly || i.itemType === 'drug');
  const rows = data.rows.filter((r) => (!supplierId || r.supplierId === supplierId) && (!drugsOnly || r.itemType === 'drug'));
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    run(() => api.post(url, formBody(form, ['purchasePrice'])), form);
  };
  const changePrice = (r: SupplierRow) => {
    const v = window.prompt(`سعر شراء ${r.item} (${r.unit})`, r.purchasePrice ?? '');
    if (v?.trim()) run(() => api.post(url, { itemId: r.itemId, supplierId: r.supplierId, purchasePrice: Number(v) }));
  };
  return (
    <Page title={prices ? 'سعر الشراء للأصناف' : 'الأدوية / الأصناف الموردة'} msg={msg}>
      <form onSubmit={save}>
        <Select name="supplierId" label="المورد" list={data.suppliers} />
        <Select name="itemId" label="الصنف" list={items} />
        <input name="purchasePrice" type="number" min={0} step="0.0001" placeholder="سعر الوحدة الصغرى" required={prices} />
        <button>{prices ? 'حفظ السعر' : 'ربط بالمورد'}</button>
      </form>
      <p>
        <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
          <option value="">كل الموردين</option>
          {data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <label><input type="checkbox" checked={drugsOnly} onChange={(e) => setDrugsOnly(e.target.checked)} /> الأدوية فقط</label>
      </p>
      <Table head={['الكود', 'الصنف', 'المورد', 'الوحدة', 'سعر الشراء', ...(prices ? ['آخر سعر استلام', 'متوسط التكلفة'] : []), '']}>
        {rows.map((r) => (
          <tr key={`${r.itemId}-${r.supplierId}`}>
            <td>{r.code}</td><td>{r.item}</td><td>{r.supplier}</td><td>{r.unit}</td><td>{r.purchasePrice}</td>
            {prices && <><td>{r.lastPrice}</td><td>{r.avgCost}</td></>}
            <td>
              {prices
                ? <button onClick={() => changePrice(r)}>تعديل السعر</button>
                : <button onClick={() => window.confirm(`فك ربط ${r.item}؟`) && run(() => api.post(`${url}/${r.itemId}/${r.supplierId}/delete`))}>فك الربط</button>}
            </td>
          </tr>
        ))}
      </Table>
    </Page>
  );
}

interface StoreRow { storeId: string; itemId: string; store: string; code: string | null; item: string; unit: string; minQty: number; maxQty: number | null; qty: number }

export function StoreItems() {
  const url = '/item-setup/store-items';
  const { data, msg, run } = useData<{ rows: StoreRow[]; stores: Opt[]; items: Opt[] }>(url, { rows: [], stores: [], items: [] });
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    run(() => api.post(url, formBody(form, ['minQty', 'maxQty'])), form);
  };
  return (
    <Page title="أصناف المخازن الفرعية" msg={msg}>
      <form onSubmit={save}>
        <Select name="storeId" label="المخزن الفرعي" list={data.stores} />
        <Select name="itemId" label="الصنف" list={data.items} />
        <input name="minQty" type="number" min={0} placeholder="حد الطلب" required />
        <input name="maxQty" type="number" min={0} placeholder="الحد الأقصى" />
        <button>حفظ</button>
      </form>
      <Table head={['المخزن', 'الكود', 'الصنف', 'الوحدة', 'الرصيد', 'حد الطلب', 'الحد الأقصى', '']}>
        {data.rows.map((r) => (
          <tr key={`${r.storeId}-${r.itemId}`} style={{ color: r.qty <= r.minQty ? '#dc2626' : undefined }}>
            <td>{r.store}</td><td>{r.code}</td><td>{r.item}</td><td>{r.unit}</td><td>{r.qty}</td><td>{r.minQty}</td><td>{r.maxQty}</td>
            <td><button onClick={() => window.confirm(`حذف ${r.item} من ${r.store}؟`) && run(() => api.post(`${url}/${r.storeId}/${r.itemId}/delete`))}>حذف</button></td>
          </tr>
        ))}
      </Table>
    </Page>
  );
}

export function StoreFinancial() {
  const url = '/item-setup/store-financial';
  const { data, msg, run } = useData<{ rows: { storeId: string; lookupId: string; store: string; category: string }[]; stores: Opt[]; categories: Opt[] }>(url, { rows: [], stores: [], categories: [] });
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    run(() => api.post(url, formBody(form)), form);
  };
  return (
    <Page title="التصنيف المالي للمخازن الرئيسية" msg={msg}>
      <form onSubmit={save}>
        <Select name="storeId" label="المخزن الرئيسي" list={data.stores} />
        <Select name="lookupId" label="التصنيف المالي" list={data.categories} />
        <button>إضافة</button>
      </form>
      <Table head={['المخزن', 'التصنيف المالي', '']}>
        {data.rows.map((r) => (
          <tr key={`${r.storeId}-${r.lookupId}`}>
            <td>{r.store}</td><td>{r.category}</td>
            <td><button onClick={() => window.confirm(`حذف ${r.category}؟`) && run(() => api.post(`${url}/${r.storeId}/${r.lookupId}/delete`))}>حذف</button></td>
          </tr>
        ))}
      </Table>
    </Page>
  );
}
