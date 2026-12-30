import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { labels } from './permissionLabels';
import { box, button, errMsg, header, input, page } from './accountsUi';

interface Group { id: string; nameAr: string; nameEn: string; role: string; permissions: string[] }

const roles: Record<string, string> = {
  admin: 'مدير النظام (كل الصلاحيات)', doctor: 'طبيب', nurse: 'تمريض', receptionist: 'استقبال',
  pharmacist: 'صيدلي', lab_tech: 'فني معمل', radiologist: 'أشعة', blood_bank: 'بنك الدم',
};
const empty = { nameAr: '', nameEn: '', role: 'receptionist', permissions: [] as string[] };

export default function UserGroups() {
  const [list, setList] = useState<Group[]>([]);
  const [all, setAll] = useState<string[]>([]);
  const [id, setId] = useState('');
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const load = async () => setList((await api.get('/user-accounts/groups')).data);
  useEffect(() => {
    Promise.all([load(), api.get('/users/permissions').then((r) => setAll(r.data))])
      .catch((err) => setError(errMsg(err)));
  }, []);

  function pick(next: string) {
    const g = list.find((x) => x.id === next);
    setId(next); setError(''); setMsg('');
    setForm(g ? { nameAr: g.nameAr, nameEn: g.nameEn, role: g.role, permissions: g.permissions } : empty);
  }

  const toggle = (p: string) => setForm((f) => ({
    ...f, permissions: f.permissions.includes(p) ? f.permissions.filter((x) => x !== p) : [...f.permissions, p],
  }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      const res = id ? await api.put(`/user-accounts/groups/${id}`, form) : await api.post('/user-accounts/groups', form);
      await load();
      setId(res.data.id);
      setMsg('تم حفظ المجموعة');
    } catch (err) {
      setError(errMsg(err));
    }
  }

  return (
    <div dir="rtl" style={page}>
      <header style={header}>
        <strong>مجموعات المستخدمين</strong>
        <span style={{ display: 'flex', gap: 16 }}>
          <Link to="/users" style={{ color: 'white' }}>المستخدمين</Link>
          <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
        </span>
      </header>
      <main style={{ padding: 24, maxWidth: 700 }}>
        <form onSubmit={save} style={{ ...box, display: 'grid', gap: 12 }}>
          <label>المجموعة
            <select style={input} value={id} onChange={(e) => pick(e.target.value)}>
              <option value="">مجموعة جديدة</option>
              {list.map((g) => <option key={g.id} value={g.id}>{g.nameAr}</option>)}
            </select>
          </label>
          <label>اسم المجموعة بالعربية *
            <input style={input} required minLength={2} value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} />
          </label>
          <label>اسم المجموعة بالإنجليزية *
            <input style={input} dir="ltr" required minLength={2} value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} />
          </label>
          <label>نوع الحساب
            <select style={input} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {Object.entries(roles).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          {form.role !== 'admin' && (
            <fieldset style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
              <legend>صلاحيات المجموعة ({form.permissions.length})</legend>
              {all.map((p) => (
                <label key={p}><input type="checkbox" checked={form.permissions.includes(p)} onChange={() => toggle(p)} /> {labels[p] ?? p}</label>
              ))}
            </fieldset>
          )}
          <div><button type="submit" style={button}>حفظ</button></div>
          {error && <p role="alert" style={{ color: '#dc2626' }}>{error}</p>}
          {msg && <p style={{ color: '#16a34a' }}>{msg}</p>}
        </form>
      </main>
    </div>
  );
}
