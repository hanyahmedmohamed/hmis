import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

interface Store { id: string; name: string }
interface User { id: string; fullName: string; email: string }

const ACTIONS: [string, string][] = [
  ['view', 'عرض'], ['request', 'طلب'], ['issue', 'صرف'], ['receive', 'استلام'],
  ['transfer', 'تحويل'], ['return', 'ارتجاع'], ['count', 'جرد'], ['approve', 'اعتماد'],
];

export default function StorePermissions() {
  const [stores, setStores] = useState<Store[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [storeId, setStoreId] = useState('');
  const [perms, setPerms] = useState<Record<string, string[]>>({});
  const [msg, setMsg] = useState('');

  useEffect(() => {
    api.get('/stores').then((r) => { setStores(r.data); if (r.data.length) setStoreId(r.data[0].id); });
    api.get('/stores/users/all').then((r) => setUsers(r.data));
  }, []);

  useEffect(() => {
    if (!storeId) return;
    api.get(`/stores/${storeId}/permissions`).then((r) => {
      const m: Record<string, string[]> = {};
      for (const p of r.data as { userId: string; actions: string[] }[]) m[p.userId] = p.actions;
      setPerms(m);
    });
  }, [storeId]);

  const toggle = (uid: string, a: string) =>
    setPerms((p) => {
      const cur = p[uid] ?? [];
      return { ...p, [uid]: cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a] };
    });

  async function save(uid: string) {
    try {
      await api.put(`/stores/${storeId}/permissions/${uid}`, { actions: perms[uid] ?? [] });
      setMsg('تم الحفظ');
    } catch { setMsg('حصل خطأ'); }
  }

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>صلاحيات المخازن</h1>
        <Link to="/">الرئيسية</Link>
      </header>
      <p style={{ color: '#2563eb' }}>{msg}</p>
      <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
        {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <table style={{ width: '100%', textAlign: 'right', marginTop: 8 }}>
        <thead><tr><th>المستخدم</th>{ACTIONS.map(([k, l]) => <th key={k}>{l}</th>)}<th></th></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>{u.fullName}</td>
              {ACTIONS.map(([k]) => (
                <td key={k}><input type="checkbox" checked={(perms[u.id] ?? []).includes(k)} onChange={() => toggle(u.id, k)} /></td>
              ))}
              <td><button onClick={() => save(u.id)}>حفظ</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}