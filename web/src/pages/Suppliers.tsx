import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

type Supplier = Record<string, string | boolean | null> & { id: string };

const COLS: [string, string][] = [
  ['nameEn', 'اسم المورد بالإنجليزية'], ['name', 'اسم المورد بالعربية'], ['isActive', 'نشط'], ['description', 'الوصف'],
  ['commercialReg', 'رقم السجل التجاري'], ['taxReg', 'رقم السجل الضريبي'], ['address', 'العنوان'], ['phone', 'رقم الهاتف'],
  ['fax', 'رقم الفاكس'], ['website', 'الموقع الإلكتروني'], ['contactName', 'اسم الشخص المسئول'],
  ['contactPhone', 'هاتف الشخص المسئول'], ['contactEmail', 'بريد الشخص المسئول'], ['notes', 'ملاحظات'],
];
const REQUIRED = ['nameEn', 'name'];
const show = (v: unknown) => (v === true ? 'نعم' : v === false ? 'لا' : String(v ?? '') || '-');
const errMsg = (e: unknown) => {
  const m = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export default function Suppliers() {
  const [list, setList] = useState<Supplier[]>([]);
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [msg, setMsg] = useState('');

  const load = () => api.get('/suppliers').then((r) => setList(r.data)).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, []);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    try {
      const body = { ...data, isActive: data.isActive === 'true' };
      if (editing) await api.put(`/suppliers/${editing.id}`, body);
      else await api.post('/suppliers', body);
      setMsg('تم الحفظ');
      setEditing(null);
      setFormKey((k) => k + 1);
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }

  const found = list.filter((s) => COLS.some(([k]) => show(s[k]).toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>الموردين</h1>
        <Link to="/stock">المخازن</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>

      <h3>{editing ? `تعديل: ${editing.name}` : 'مورد جديد'}</h3>
      <form key={`${editing?.id ?? 'new'}-${formKey}`} onSubmit={save}
        style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
        {COLS.map(([k, label]) => (
          <label key={k} style={{ display: 'grid', gap: 4 }}>
            <span>{label}{REQUIRED.includes(k) && ' *'}</span>
            {k === 'isActive'
              ? <select name={k} defaultValue={String(editing?.[k] ?? true)}><option value="true">نعم</option><option value="false">لا</option></select>
              : <input name={k} defaultValue={String(editing?.[k] ?? '')} required={REQUIRED.includes(k)} type={k === 'contactEmail' ? 'email' : 'text'} />}
          </label>
        ))}
        <div style={{ gridColumn: '1 / -1' }}>
          <button>{editing ? 'حفظ التعديل' : 'إضافة'}</button>
          {editing && <button type="button" onClick={() => setEditing(null)}>إلغاء</button>}
        </div>
      </form>

      <p><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث في كل الأعمدة" style={{ padding: 8, minWidth: 320 }} /></p>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', textAlign: 'right', whiteSpace: 'nowrap' }}>
          <thead><tr><th></th>{COLS.map(([k, label]) => <th key={k} style={{ padding: '4px 10px' }}>{label}</th>)}</tr></thead>
          <tbody>
            {found.map((s) => (
              <tr key={s.id}>
                <td><button onClick={() => { setEditing(s); window.scrollTo(0, 0); }}>تعديل</button></td>
                {COLS.map(([k]) => <td key={k} style={{ padding: '4px 10px' }}>{show(s[k])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!found.length && <p>لا يوجد موردين</p>}
    </div>
  );
}
