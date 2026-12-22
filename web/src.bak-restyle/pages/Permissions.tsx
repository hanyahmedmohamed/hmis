import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface U {
  id: string;
  email: string;
  fullName?: string;
  role: string;
  permissions: string[];
}

const labels: Record<string, string> = {
  'employees.manage': 'إدارة الموظفين',
  'schedule.manage': 'إدارة جداول الورديات',
  'attendance.record': 'تسجيل الحضور والانصراف',
  'attendance.view': 'عرض سجلات الحضور',
  'attendance.edit': 'تصحيح سجلات الحضور',
  'overtime.approve': 'اعتماد الإضافي',
};

function errMsg(err: unknown) {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data
    ?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
}

export default function Permissions() {
  const [users, setUsers] = useState<U[]>([]);
  const [all, setAll] = useState<string[]>([]);
  const [userId, setUserId] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    Promise.all([api.get('/users'), api.get('/users/permissions')])
      .then(([u, p]) => {
        setUsers(u.data);
        setAll(p.data);
      })
      .catch((err) => setError(errMsg(err)));
  }, []);

  function pick(id: string) {
    setUserId(id);
    setMsg('');
    setError('');
    setSelected(users.find((u) => u.id === id)?.permissions ?? []);
  }

  function toggle(p: string) {
    setSelected((s) => (s.includes(p) ? s.filter((x) => x !== p) : [...s, p]));
  }

  async function save() {
    setError('');
    setMsg('');
    try {
      const res = await api.patch(`/users/${userId}/permissions`, { permissions: selected });
      setUsers((us) => us.map((u) => (u.id === userId ? { ...u, permissions: res.data.permissions ?? selected } : u)));
      setMsg('تم حفظ الصلاحيات');
    } catch (err) {
      setError(errMsg(err));
    }
  }

  const current = users.find((u) => u.id === userId);

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>إدارة الصلاحيات</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, maxWidth: 560 }}>
        <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
          <label>المستخدم</label>
          <select style={{ padding: 8, width: '100%', boxSizing: 'border-box' }} value={userId} onChange={(e) => pick(e.target.value)}>
            <option value="">اختر مستخدم</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName ? `${u.fullName} - ` : ''}{u.email} ({u.role})
              </option>
            ))}
          </select>

          {current && (
            <>
              {current.role === 'admin' && (
                <p style={{ color: '#64748b' }}>مدير النظام عنده كل الصلاحيات تلقائياً.</p>
              )}
              <div style={{ margin: '16px 0', display: 'grid', gap: 10 }}>
                {all.map((p) => (
                  <label key={p} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input type="checkbox" checked={selected.includes(p)} onChange={() => toggle(p)} />
                    {labels[p] ?? p}
                    <code style={{ color: '#94a3b8', fontSize: 12 }}>{p}</code>
                  </label>
                ))}
              </div>
              <button onClick={save} style={{ padding: '8px 20px', background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
                حفظ
              </button>
            </>
          )}
          {error && <p style={{ color: '#dc2626' }}>{error}</p>}
          {msg && <p style={{ color: '#16a34a' }}>{msg}</p>}
        </section>
      </main>
    </div>
  );
}