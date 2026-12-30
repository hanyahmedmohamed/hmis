import { useEffect, useState } from 'react';
import type { FormEvent, InputHTMLAttributes } from 'react';
import { translit } from './translit';
import NationalitySelect from './NationalitySelect';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

interface Patient {
  id: string;
  mrn: string;
  fullName: string;
  nationalId: string | null;
  dob: string;
  gender: string;
  phone: string | null;
  isVip: boolean;
  companyId: string | null;
  fullNameEn: string | null;
  address: string | null;
  details: Record<string, unknown> | null;
}

const input = { padding: 8, width: '100%', boxSizing: 'border-box' as const };

const full = { gridColumn: '1 / -1' };

function age(dob: string) {
  if (!dob) return '';
  const b = new Date(`${dob}T00:00`);
  const n = new Date();
  let months = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth();
  if (n.getDate() < b.getDate()) months--;
  if (months < 0) return '';
  if (months === 0) return `${Math.floor((n.getTime() - b.getTime()) / 86_400_000)} يوم`;
  return months < 12 ? `${months} شهر` : `${Math.floor(months / 12)} سنة`;
}

export default function Patients() {
  const { user, hasRole } = useAuth();
  const canCreate = user?.role === 'admin' || hasRole('receptionist');

  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const [ar, setAr] = useState(['', '', '', '']);
  const [en, setEn] = useState(['', '', '', '']);
  const [dob, setDob] = useState('');
  const [photo, setPhoto] = useState('');
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [editing, setEditing] = useState<Patient | null>(null);

  useEffect(() => {
    if (canCreate) api.get('/charges/companies').then((r) => setCompanies(r.data)).catch(() => setError('تعذّر تحميل الشركات'));
  }, [canCreate]);

  // الصورة بتتصغّر قبل الرفع
  async function pickPhoto(file?: File) {
    if (!file) return setPhoto('');
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 300 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = img.width * scale;
    c.height = img.height * scale;
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    setPhoto(c.toDataURL('image/jpeg', 0.8));
  }

  async function load(q = '') {
    try {
      const res = await api.get('/patients', { params: { search: q } });
      setPatients(res.data);
    } catch {
      setError('تعذّر تحميل المرضى');
    }
  }

  useEffect(() => {
    load();
  }, []);

  function startEdit(p: Patient | null) {
    setEditing(p);
    setError('');
    setMsg('');
    setPhoto('');
    setDob(p?.dob ?? '');
    // المرضى القدام ممكن ميكونش اسمهم متقسم
    const split = (saved: unknown, whole: string | null) => {
      if (Array.isArray(saved)) return saved as string[];
      const w = whole?.trim() ? whole.trim().split(/\s+/) : [];
      return [w[0] ?? '', w[1] ?? '', w[2] ?? '', w.slice(3).join(' ')];
    };
    setAr(p ? split(p.details?.nameAr, p.fullName) : ['', '', '', '']);
    setEn(p ? split(p.details?.nameEn, p.fullNameEn) : ['', '', '', '']);
    if (p) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // القيمة الحالية للحقل وقت التعديل
  const current = (name: string): unknown =>
    editing ? ((editing as unknown as Record<string, unknown>)[name] ?? editing.details?.[name]) : undefined;

  async function handleAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    setMsg('');
    const form = e.currentTarget;
    const f = new FormData(form);
    const body: Record<string, string | boolean> = {};
    f.forEach((v, k) => { if (typeof v === 'string' && v.trim()) body[k] = v.trim(); });
    for (const k of ['isVip', 'notifyEmail', 'notifySms']) body[k] = f.has(k);
    ar.forEach((v, i) => { body[`nameAr${i + 1}`] = v; body[`nameEn${i + 1}`] = en[i]; });
    if (photo) body.photo = photo;
    if (editing && editing.companyId && body.companyId !== editing.companyId
      && !window.confirm('تغيير الشركة هيعيد تسعير الخدمات والإقامة الحالية. تكمل؟')) return;
    try {
      if (editing) {
        const { pricing } = (await api.patch(`/patients/${editing.id}`, body)).data;
        startEdit(null);
        setMsg(!pricing ? 'تم حفظ التعديل'
          : `تم حفظ التعديل. اتعاد تسعير ${pricing.repriced} خدمة${pricing.admission ? ' والإقامة' : ''}${pricing.paid ? `، و${pricing.paid} بند مدفوع فضل زي ما هو` : ''}`);
        load(search);
        return;
      }
      const res = await api.post('/patients', body);
      setMsg(`تم التسجيل. رقم الملف: ${res.data.mrn}`);
      form.reset();
      setAr(['', '', '', '']);
      setEn(['', '', '', '']);
      setDob('');
      setPhoto('');
      load(search);
    } catch (err: unknown) {
      const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
      setError(Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ'));
    }
  }

  const field = (label: string, name: string, props: InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label>{label}{props.required ? ' *' : ''}<input style={input} name={name} defaultValue={current(name) as string | undefined} {...props} /></label>
  );
  const select = (label: string, name: string, options: [string, string][], required = false) => (
    <label>{label}{required ? ' *' : ''}
      <select style={input} name={name} required={required} defaultValue={current(name) as string | undefined}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
    </label>
  );
  const check = (label: string, name: string) => <label><input type="checkbox" name={name} defaultChecked={!!current(name)} /> {label}</label>;
  const labels = ['الاسم الأول', 'الاسم الأوسط', 'الاسم الأخير', 'اسم العائلة'];

  return (
    <div dir="rtl" style={{ minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>المرضى</strong>
        <Link to="/" style={{ color: 'white' }}>الرئيسية</Link>
      </header>

      <main style={{ padding: 24, display: 'grid', gap: 24 }}>
        {canCreate && (
          <form key={editing?.id ?? 'new'} onSubmit={handleAdd} style={{ background: 'white', padding: 20, borderRadius: 12, display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
            <h3 style={full}>{editing ? `تعديل بيانات المريض ${editing.mrn}` : 'تسجيل مريض جديد — البيانات العامة'}</h3>
            <div style={full}>{check('VIP', 'isVip')}</div>
            {labels.map((l, i) => (
              <label key={l}>{l} (عربي) *
                <input style={input} required value={ar[i]} onChange={(e) => {
                  setAr(ar.map((x, j) => (j === i ? e.target.value : x)));
                  setEn(en.map((x, j) => (j === i ? translit(e.target.value) : x)));
                }} />
              </label>
            ))}
            {labels.map((l, i) => (
              <label key={l}>{l} (English) *
                <input style={input} dir="ltr" required value={en[i]} onChange={(e) => setEn(en.map((x, j) => (j === i ? e.target.value : x)))} />
              </label>
            ))}
            {select('الجنس', 'gender', [['', 'اختر...'], ['M', 'ذكر'], ['F', 'أنثى']], true)}
            {field('تاريخ الميلاد', 'dob', { type: 'date', required: true, max: new Date().toLocaleDateString('en-CA'), onChange: (e) => setDob(e.target.value) })}
            <label>السن<input style={input} readOnly value={age(dob)} /></label>
            {field('مكان الميلاد', 'birthPlace')}
            {select('نوع تحقيق الشخصية', 'idType', [['national_id', 'رقم قومي'], ['passport', 'جواز سفر'], ['birth_certificate', 'شهادة ميلاد'], ['other', 'أخرى']])}
            {field('رقم إثبات الشخصية', 'nationalId', { required: true })}
            {select('الحالة الاجتماعية', 'maritalStatus', [['', '-'], ['single', 'أعزب'], ['married', 'متزوج'], ['divorced', 'مطلق'], ['widowed', 'أرمل']])}
            <label>الجنسية *
              <NationalitySelect style={input} name="nationality" required defaultValue={(current('nationality') as string | undefined) ?? 'مصرى'} />
            </label>
            {field('الوظيفة', 'job')}
            {field('رقم الموبايل', 'phone', { type: 'tel', required: true })}
            {field('رقم الهاتف', 'homePhone', { type: 'tel' })}
            {select('تم معرفتنا من', 'referralSource', [['', 'اختر...'], ['طبيب', 'طبيب'], ['صديق أو قريب', 'صديق أو قريب'], ['إنترنت', 'إنترنت'], ['إعلان', 'إعلان'], ['الشركة', 'الشركة'], ['أخرى', 'أخرى']], true)}
            {/* الشركات بتتحمل بعد الفورم، عشان كده الـ key */}
            <label key={companies.length}>الشركة
              <select style={input} name="companyId" defaultValue={editing?.companyId ?? (editing ? '' : companies[0]?.id)}>
                {editing && !editing.companyId && <option value="">بدون تغيير</option>}
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            {field('البريد الإلكتروني', 'email', { type: 'email' })}
            {field('رقم الضمان الاجتماعي', 'ssn')}
            {check('إرسال إشعار بالبريد الإلكتروني', 'notifyEmail')}
            {check('إرسال إشعار عبر الرسائل القصيرة', 'notifySms')}
            <label style={full}>الملاحظات<textarea style={input} name="notes" defaultValue={current('notes') as string | undefined} /></label>
            <label>الصورة<input type="file" accept="image/*" onChange={(e) => pickPhoto(e.target.files?.[0])} /></label>
            {photo && <img src={photo} alt="صورة المريض" style={{ maxWidth: 100 }} />}
            {error && <p style={{ ...full, color: '#dc2626' }}>{error}</p>}
            {msg && <p style={{ ...full, color: '#16a34a' }}>{msg}</p>}
            <button type="submit" style={{ ...full, padding: 10, background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer' }}>
              {editing ? 'حفظ التعديل' : 'تسجيل'}
            </button>
            {editing && <button type="button" style={{ ...full, padding: 10 }} onClick={() => startEdit(null)}>إلغاء التعديل</button>}
          </form>
        )}

        <section style={{ background: 'white', padding: 20, borderRadius: 12 }}>
          <input
            style={{ ...input, marginBottom: 12 }}
            placeholder="ابحث بالاسم أو MRN أو رقم الإثبات أو الموبايل"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              load(e.target.value);
            }}
          />
          {!canCreate && error && <p style={{ color: '#dc2626' }}>{error}</p>}
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'right', borderBottom: '2px solid #e2e8f0' }}>
                <th>MRN</th>
                <th>الاسم</th>
                <th>الميلاد</th>
                <th>النوع</th>
                <th>الموبايل</th>
                {canCreate && <th>الشركة</th>}
                {canCreate && <th></th>}
              </tr>
            </thead>
            <tbody>
              {patients.map((p) => (
                <tr key={p.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td>{p.mrn}</td>
                  <td>{p.fullName}{p.isVip ? ' ⭐' : ''}</td>
                  <td>{p.dob}</td>
                  <td>{p.gender === 'M' ? 'ذكر' : 'أنثى'}</td>
                  <td>{p.phone}</td>
                  {canCreate && <td>{companies.find((c) => c.id === p.companyId)?.name ?? '-'}</td>}
                  {canCreate && <td><button type="button" onClick={() => startEdit(p)}>تعديل</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
          {patients.length === 0 && <p>لا يوجد مرضى</p>}
        </section>
      </main>
    </div>
  );
}