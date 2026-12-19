import { useState } from 'react';
import { api } from '../api';

interface Profile { allergies: string; chronic: string; medications: string }
const fields: [keyof Profile, string][] = [
  ['allergies', 'الحساسية'],
  ['chronic', 'أمراض مزمنة'],
  ['medications', 'أدوية حالية'],
];

export default function ProfileBox({ patientId }: { patientId: string }) {
  const [p, setP] = useState<Profile | null>(null);
  const [msg, setMsg] = useState('');

  async function open() {
    setMsg('');
    try {
      setP((await api.get(`/patient-profile/${patientId}`)).data);
    } catch {
      setMsg('تعذّر تحميل الملف الطبي');
    }
  }

  async function save() {
    try {
      await api.put(`/patient-profile/${patientId}`, p);
      setMsg('تم الحفظ');
    } catch {
      setMsg('تعذّر الحفظ');
    }
  }

  if (!p) return <span><button onClick={open}>الملف الطبي</button> {msg}</span>;

  return (
    <div style={{ border: '1px solid #cbd5e1', borderRadius: 8, padding: 10, margin: '8px 0' }}>
      {p.allergies && <p style={{ color: '#dc2626', fontWeight: 700 }}>⚠️ حساسية: {p.allergies}</p>}
      {fields.map(([key, label]) => (
        <label key={key} style={{ display: 'block', marginBottom: 6 }}>
          {label}
          <textarea style={{ display: 'block', width: '100%', boxSizing: 'border-box' }} rows={2} value={p[key]}
            onChange={(e) => setP({ ...p, [key]: e.target.value })} />
        </label>
      ))}
      <button onClick={save}>حفظ</button> <button onClick={() => setP(null)}>إغلاق</button> {msg}
    </div>
  );
}
