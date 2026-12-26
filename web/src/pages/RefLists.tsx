import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { canOpen } from '../screens';
import { REF_KINDS } from './refKinds';

interface Row { id: string; name: string; nameEn: string | null; code: string | null; isActive: boolean }

const errMsg = (e: unknown) => {
  const m = (e as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
};

export function RefMenu() {
  const { can } = useAuth();
  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>البيانات الأساسية</h1><Link to="/">الرئيسية</Link></header>
      <ul>
        {Object.entries(REF_KINDS).filter(([k]) => canOpen(`/setup/${k}`, can)).map(([k, title]) => (
          <li key={k}><Link to={`/setup/${k}`}>{title}</Link></li>
        ))}
      </ul>
    </div>
  );
}

export default function RefList() {
  const { kind = '' } = useParams();
  return <List key={kind} kind={kind} />;
}

function List({ kind }: { kind: string }) {
  // آلة البصمة بيتسجل عنوانها على الشبكة في خانة الكود
  const codeLabel = kind === 'fingerprint-devices' ? 'العنوان (IP:Port)' : 'الكود';
  const [rows, setRows] = useState<Row[]>([]);
  const [edit, setEdit] = useState<Row | null>(null);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');
  const load = () => { api.get(`/ref-lists/${kind}`).then((r) => setRows(r.data)).catch((e) => setMsg(errMsg(e))); };
  useEffect(load, [kind]);

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    try {
      if (edit) await api.put(`/ref-lists/${kind}/${edit.id}`, body);
      else await api.post(`/ref-lists/${kind}`, body);
      form.reset(); setEdit(null); setMsg('تم الحفظ'); load();
    } catch (err) { setMsg(errMsg(err)); }
  };
  const toggle = async (r: Row) => {
    try {
      await api.put(`/ref-lists/${kind}/${r.id}`, { name: r.name, nameEn: r.nameEn ?? '', code: r.code ?? '', isActive: !r.isActive });
      load();
    } catch (err) { setMsg(errMsg(err)); }
  };

  return (
    <div className="page" dir="rtl">
      <header className="page-top"><h1>{REF_KINDS[kind]}</h1><Link to="/setup">البيانات الأساسية</Link></header>
      <p style={{ color: '#2563eb' }}>{msg}</p>
      <form key={edit?.id ?? 'new'} onSubmit={save}>
        <input name="name" placeholder="الاسم" defaultValue={edit?.name} required />
        <input name="nameEn" placeholder="الاسم بالإنجليزي" defaultValue={edit?.nameEn ?? ''} />
        <input name="code" placeholder={codeLabel} defaultValue={edit?.code ?? ''} />
        <button type="submit">{edit ? 'حفظ التعديل' : 'إضافة'}</button>
        {edit && <button type="button" onClick={() => setEdit(null)}>إلغاء</button>}
      </form>
      <input placeholder="بحث" value={search} onChange={(e) => setSearch(e.target.value)} />
      <table style={{ width: '100%', textAlign: 'right' }}>
        <thead><tr><th>{codeLabel}</th><th>الاسم</th><th>بالإنجليزي</th><th>الحالة</th><th /></tr></thead>
        <tbody>
          {rows.filter((r) => `${r.code} ${r.name} ${r.nameEn}`.toLowerCase().includes(search.toLowerCase())).map((r) => (
            <tr key={r.id}>
              <td>{r.code}</td><td>{r.name}</td><td>{r.nameEn}</td><td>{r.isActive ? 'مفعل' : 'موقوف'}</td>
              <td>
                <button onClick={() => setEdit(r)}>تعديل</button>
                <button onClick={() => toggle(r)}>{r.isActive ? 'إيقاف' : 'تفعيل'}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
