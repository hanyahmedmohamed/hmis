import ProfileBox from './ProfileBox';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Visit {
  id: string; patientId: string; fullName: string; mrn: string; type: string; triage: number | null;
  complaint: string; bp: string | null; pulse: number | null; temp: string | null; spo2: number | null;
  diagnosis: string | null; treatment: string | null; status: string; createdAt: string;
}

export default function Visits() {
  const { user } = useAuth();
  const role = user?.role ?? '';
  const [visits, setVisits] = useState<Visit[]>([]);
  const [patients, setPatients] = useState<{ id: string; mrn: string; fullName: string }[]>([]);
  const [filter, setFilter] = useState('');
  const [type, setType] = useState('clinic');
  const [msg, setMsg] = useState('');
  const [drugs, setDrugs] = useState<{ id: string; name: string }[]>([]);

  const load = () => api.get('/visits', { params: { patientId: filter || undefined } })
    .then((r) => setVisits(r.data)).catch(() => setMsg('تعذّر التحميل'));
  useEffect(() => { load(); }, [filter]);
  useEffect(() => { api.get('/drugs/stock').then((r) => setDrugs(r.data)).catch(() => undefined); }, []);
  useEffect(() => { api.get('/patients').then((r) => setPatients(r.data)).catch(() => undefined); }, []);

  async function send(e: FormEvent<HTMLFormElement>, method: 'post' | 'patch', url: string) {
    e.preventDefault();
    const form = e.currentTarget;
    const data: Record<string, string | number> = {};
    new FormData(form).forEach((v, k) => {
      if (v !== '') data[k] = ['triage', 'pulse', 'temp', 'spo2', 'quantity'].includes(k) ? Number(v) : String(v);
    });
    try {
      await api.request({ method, url, data });
      form.reset();
      setMsg('تم الحفظ');
      load();
    } catch (err) {
      const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      setMsg(Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ'));
    }
  }

  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', padding: 24 }}>
      <Link to="/">الرئيسية</Link>
      <h2>العيادات والطوارئ</h2>
      <p>{msg}</p>
      <form onSubmit={(e) => send(e, 'post', '/visits')}>
        <select name="patientId" required>
          <option value="">المريض</option>
          {patients.map((p) => <option key={p.id} value={p.id}>{p.mrn} - {p.fullName}</option>)}
        </select>
        <select name="type" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="clinic">عيادة</option>
          <option value="emergency">طوارئ</option>
        </select>
        {type === 'emergency' && (
          <select name="triage">
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>فرز {n}{n === 1 ? ' (حرج)' : ''}</option>)}
          </select>
        )}
        <input name="complaint" placeholder="الشكوى" required />
        <button>تسجيل زيارة</button>
      </form>

      {filter && <button onClick={() => setFilter('')}>عرض كل المرضى</button>}

      {visits.map((v) => (
        <details key={v.id} style={{ border: '1px solid #cbd5e1', borderRadius: 8, padding: 10, marginTop: 8 }}>
          <summary style={{ color: v.type === 'emergency' && v.status !== 'done' ? '#dc2626' : undefined }}>
            {v.fullName} | {v.type === 'emergency' ? `طوارئ (فرز ${v.triage})` : 'عيادة'} | {v.complaint} | {v.status === 'done' ? 'تم الكشف' : 'في الانتظار'} | {new Date(v.createdAt).toLocaleString('ar-EG')}
          </summary>
          <p>الضغط: {v.bp ?? '—'} | النبض: {v.pulse ?? '—'} | الحرارة: {v.temp ?? '—'} | الأكسجين: {v.spo2 ?? '—'}</p>
          {v.diagnosis && <p>التشخيص: {v.diagnosis}<br />العلاج: {v.treatment}</p>}
          <button onClick={() => setFilter(v.patientId)}>تاريخ المريض</button>
          {role !== 'receptionist' && <ProfileBox patientId={v.patientId} />}
          {v.status !== 'done' && role !== 'receptionist' && (
            <form onSubmit={(e) => send(e, 'patch', `/visits/${v.id}/vitals`)}>
              <input name="bp" placeholder="الضغط 120/80" />
              <input name="pulse" type="number" placeholder="النبض" />
              <input name="temp" type="number" step="0.1" placeholder="الحرارة" />
              <input name="spo2" type="number" placeholder="الأكسجين %" />
              <button>حفظ العلامات</button>
            </form>
          )}
          {v.status !== 'done' && (role === 'doctor' || role === 'admin') && (
            <form onSubmit={(e) => send(e, 'post', `/visits/${v.id}/prescribe`)}>
              <select name="drugId" required>
                <option value="">الدواء</option>
                {drugs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input name="quantity" type="number" min={1} placeholder="الكمية" required />
              <input name="instructions" placeholder="الجرعة" />
              <button>وصف دواء</button>
            </form>
          )}
          {v.status !== 'done' && (role === 'doctor' || role === 'admin') && (
            <form onSubmit={(e) => send(e, 'patch', `/visits/${v.id}/close`)}>
              <input name="diagnosis" placeholder="التشخيص" required />
              <input name="treatment" placeholder="العلاج" required />
              <button>إنهاء الكشف</button>
            </form>
          )}
        </details>
      ))}
    </div>
  );
}


