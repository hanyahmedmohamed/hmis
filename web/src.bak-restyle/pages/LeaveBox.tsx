import { useState } from 'react';
import { api } from '../api';

export default function LeaveBox({ employees }: { employees: { id: string; fullName: string }[] }) {
  const [employeeId, setEmployeeId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [msg, setMsg] = useState('');

  async function send(method: 'post' | 'delete', ok: string) {
    setMsg('');
    try {
      await api.request({ method, url: '/leaves', data: { employeeId, from, to } });
      setMsg(ok);
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      setMsg(Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ'));
    }
  }

  const ready = !!(employeeId && from && to);

  return (
    <section style={{ background: 'white', padding: 20, borderRadius: 12, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
      <strong>إجازة مدفوعة</strong>
      <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
        <option value="">اختر الموظف</option>
        {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
      </select>
      من <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      إلى <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      <button disabled={!ready} onClick={() => send('post', 'تم تسجيل الإجازة')}>تسجيل</button>
      <button disabled={!ready} onClick={() => send('delete', 'تم إلغاء الإجازة')}>إلغاء الإجازة</button>
      <span>{msg}</span>
    </section>
  );
}
