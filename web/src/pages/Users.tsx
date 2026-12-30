import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { labels } from './permissionLabels';
import { box, button, cell, errMsg, header, input, page } from './accountsUi';

interface Account {
  id: string; username: string | null; nameEn: string | null; nameAr: string; isActive: boolean;
  groupIds: string[]; permissions: string[]; email: string | null; loginEmail: string;
  phone: string | null; notes: string | null; employeeCode: string | null;
  employeeActive: boolean | null;
}
interface Emp { code: string; fullName: string; nameEn: string; userId: string | null; isActive: boolean }
interface Group { id: string; nameAr: string; role: string; permissions: string[] }

const empty = {
  username: '', nameEn: '', nameAr: '', employeeCode: '', isActive: true, groupIds: [] as string[],
  email: '', phone: '', notes: '', password: '', permissions: [] as string[],
};

export default function Users() {
  const [list, setList] = useState<Account[]>([]);
  const [employees, setEmployees] = useState<Emp[]>([]);
  const [all, setAll] = useState<string[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<Account | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    const [u, e, g, p] = await Promise.all([
      api.get('/user-accounts'), api.get('/user-accounts/employees'), api.get('/user-accounts/groups'),
      api.get('/users/permissions'),
    ]);
    setList(u.data); setEmployees(e.data); setGroups(g.data); setAll(p.data);
  }
  useEffect(() => { load().catch((err) => setError(errMsg(err))); }, []);

  const set = (k: keyof typeof empty, v: string | boolean | string[]) => setForm((f) => ({ ...f, [k]: v }));
  const flip = (items: string[], x: string) => (items.includes(x) ? items.filter((i) => i !== x) : [...items, x]);
  const chosen = groups.filter((g) => form.groupIds.includes(g.id));
  const fromGroups = new Set(chosen.flatMap((g) => g.permissions));
  const isAdmin = chosen.some((g) => g.role === 'admin');
  const emp = employees.find((e) => e.code === form.employeeCode.trim());

  // اختيار رقم الموظف بيملا الأسماء الفاضية من ملفه
  function pickEmployee(code: string) {
    const e = employees.find((x) => x.code === code.trim());
    setForm((f) => ({ ...f, employeeCode: code, nameAr: f.nameAr || e?.fullName || '', nameEn: f.nameEn || e?.nameEn || '' }));
  }

  function reset() { setEditing(null); setForm(empty); setError(''); }

  function edit(a: Account) {
    setEditing(a); setError(''); setMsg('');
    setForm({
      ...empty, username: a.username ?? '', nameEn: a.nameEn ?? '', nameAr: a.nameAr, employeeCode: a.employeeCode ?? '',
      isActive: a.isActive, groupIds: a.groupIds, permissions: a.permissions, email: a.email ?? '', phone: a.phone ?? '', notes: a.notes ?? '',
    });
    window.scrollTo({ top: 0 });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setError(''); setMsg(''); setSaving(true);
    try {
      if (editing) await api.put(`/user-accounts/${editing.id}`, form);
      else await api.post('/user-accounts', form);
      reset();
      await load();
      setMsg('تم حفظ المستخدم');
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  }

  const q = search.trim().toLowerCase();
  const shown = list.filter((a) => !q || [a.username, a.nameAr, a.nameEn, a.employeeCode, a.loginEmail]
    .some((v) => v?.toLowerCase().includes(q)));

  return (
    <div dir="rtl" style={page}>
      <header style={header}>
        <strong>المستخدمين</strong>
        <span style={{ display: 'flex', gap: 16 }}>
          <Link to="/user-groups" style={{ color: 'white' }}>مجموعات المستخدمين</Link>
          <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
        </span>
      </header>
      <main style={{ padding: 24, display: 'grid', gap: 20 }}>
        <form onSubmit={save} style={box}>
          <h3 style={{ marginTop: 0 }}>{editing ? `تعديل: ${editing.nameAr}` : 'إضافة مستخدم'}</h3>
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
            <label>اسم المستخدم *
              <input style={input} dir="ltr" required pattern="[A-Za-z0-9._\-]{3,50}" title="حروف إنجليزية وأرقام و . _ -" autoComplete="off" value={form.username} onChange={(e) => set('username', e.target.value)} />
            </label>
            <label>{editing ? 'كلمة مرور جديدة (اختياري)' : 'كلمة المرور *'}
              <input style={input} dir="ltr" type="password" required={!editing} minLength={6} autoComplete="new-password" value={form.password} onChange={(e) => set('password', e.target.value)} />
            </label>
            <label>رقم الموظف
              <input style={input} list="employee-codes" value={form.employeeCode} onChange={(e) => pickEmployee(e.target.value)} />
              <datalist id="employee-codes">
                {employees.filter((x) => !x.userId || x.userId === editing?.id).map((x) => <option key={x.code} value={x.code}>{x.fullName}</option>)}
              </datalist>
              {form.employeeCode && (
                <small style={{ color: emp ? '#64748b' : '#dc2626' }}>
                  {emp ? `${emp.fullName}${emp.isActive ? '' : ' (موقوف في شؤون الموظفين، مش هيقدر يدخل)'}` : 'رقم غير موجود'}
                </small>
              )}
            </label>
            <label>الاسم باللغة الإنجليزية *
              <input style={input} dir="ltr" required minLength={2} value={form.nameEn} onChange={(e) => set('nameEn', e.target.value)} />
            </label>
            <label>الاسم باللغة العربية *
              <input style={input} required minLength={2} value={form.nameAr} onChange={(e) => set('nameAr', e.target.value)} />
            </label>
            <label>البريد الإلكتروني
              <input style={input} dir="ltr" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} />
            </label>
            <label>رقم الهاتف
              <input style={input} dir="ltr" type="tel" maxLength={30} value={form.phone} onChange={(e) => set('phone', e.target.value)} />
            </label>
            <label style={{ gridColumn: '1 / -1' }}>الملاحظات
              <textarea style={input} rows={3} maxLength={1000} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
            </label>
          </div>
          <fieldset style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 16 }}>
            <legend>مجموعات المستخدم * (ممكن أكتر من واحدة)</legend>
            {groups.map((g) => (
              <label key={g.id}><input type="checkbox" checked={form.groupIds.includes(g.id)} onChange={() => set('groupIds', flip(form.groupIds, g.id))} /> {g.nameAr}</label>
            ))}
          </fieldset>
          {isAdmin ? <p>مدير النظام عنده كل الصلاحيات.</p> : (
            <details style={{ marginTop: 12 }}>
              <summary>صلاحيات فردية ({form.permissions.filter((p) => !fromGroups.has(p)).length} زيادة على المجموعات)</summary>
              <p>
                <button type="button" onClick={() => set('permissions', [])}>امسح كل الصلاحيات الفردية</button>
              </p>
              <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
                {all.map((p) => (
                  <label key={p}>
                    <input type="checkbox" disabled={fromGroups.has(p)} checked={fromGroups.has(p) || form.permissions.includes(p)} onChange={() => set('permissions', flip(form.permissions, p))} />
                    {' '}{labels[p] ?? p}{fromGroups.has(p) && <small> (من المجموعة)</small>}
                  </label>
                ))}
              </div>
            </details>
          )}
          <p><label><input type="checkbox" checked={form.isActive} onChange={(e) => set('isActive', e.target.checked)} /> نشط</label></p>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" style={button} disabled={saving}>{saving ? 'جاري الحفظ...' : 'حفظ'}</button>
            {editing && <button type="button" onClick={reset}>إلغاء</button>}
          </div>
          {error && <p role="alert" style={{ color: '#dc2626' }}>{error}</p>}
          {msg && <p style={{ color: '#16a34a' }}>{msg}</p>}
        </form>

        <section style={{ ...box, overflowX: 'auto' }}>
          <input style={{ ...input, maxWidth: 320 }} placeholder="بحث بالاسم أو رقم الموظف" value={search} onChange={(e) => setSearch(e.target.value)} />
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
            <thead>
              <tr>{['اسم المستخدم', 'الاسم', 'رقم الموظف', 'المجموعة', 'الحالة', ''].map((h) => <th key={h} style={cell}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {shown.map((a) => (
                <tr key={a.id}>
                  <td style={cell} dir="ltr">{a.username ?? a.loginEmail}</td>
                  <td style={cell}>{a.nameAr}</td>
                  <td style={cell}>{a.employeeCode ?? '—'}</td>
                  <td style={cell}>{groups.filter((g) => a.groupIds.includes(g.id)).map((g) => g.nameAr).join('، ') || '—'}</td>
                  <td style={cell}>{!a.isActive ? 'موقوف' : a.employeeActive === false ? 'الموظف موقوف' : 'نشط'}</td>
                  <td style={cell}><button onClick={() => edit(a)}>تعديل</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>
    </div>
  );
}
