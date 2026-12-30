import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import NationalitySelect from './NationalitySelect';
import { translit } from './translit';

// key|label|type   (* = مطلوب)
const SECTIONS: [string, string][] = [
  ['البيانات الشخصية', `code|كود البصمة*
firstAr|الاسم الأول بالعربية*
middleAr|الاسم الثانى بالعربية*
lastAr|الاسم الثالث بالعربية*
familyAr|العائلة بالعربية*
firstEn|First Name*
middleEn|Second Name*
lastEn|Third Name*
familyEn|Family Name*
birthDate|تاريخ الميلاد*|date
gender|النوع*|ذكر,أنثى
nationalId|الرقم القومى*
idExpiry|تاريخ انتهاء الرقم القومى|date
nationality|الجنسية*|nationality
marital|الحالة الاجتماعية|أعزب,متزوج,مطلق,أرمل
notes|ملاحظات`],
  ['بيانات الوظيفة', `hireDate|تاريخ التعيين*|date
contractMonths|مدة العقد بالشهور*|number
probationMonths|فترة الاختبار بالشهور|number
probationStatus|حالة الاختبار|تحت الاختبار,اجتاز,لم يجتز
department|الإدارة الحالية*|departments
position|الوظيفة الحالية*|positions
jobType|الحالة الوظيفية*|دوام كلى,دوام جزئى,العمل بالوردية
applicationNo|رقم طلب الوظيفة
startTime|وقت العمل الأساسى|time
dailyHours|عدد ساعات العمل*|number
noHolidays|استثناء الوظيفة من العطلات الرسمية|check
leavePlan|خطة الأجازات*|leavePlans
leaveAfterMonths|الأجازة مسموحة بعد (شهور من التعيين)|number
manager|المدير المباشر*|employees`],
  ['التأمينات', `insuranceStatus|الحالة التأمينية*|مؤمن عليه,غير مؤمن عليه
insuranceOffice|مكتب التأمينات التابع
insuranceNo|الرقم التأمينى
insuranceDate|التاريخ التأمينى|date
taxRegister|التسجيل الضريبى`],
  ['المرتب والدفع', `paymentMethod|طريقة الدفع|نقدى,تحويل بنكى,شيك
bank|البنك
bankAccount|رقم الحساب البنكى
iban|رقم الأيبان
baseSalary|المرتب الأساسى (التأمينى)|number
socialEstimate|تقدير التأمين الاجتماعى|number
variableSalary|الراتب المتغير|number
taxEstimate|تقدير الضريبة|number
housing|بدل إقامة|number
medical|التأمين الطبى|number
transport|بدل انتقالات|number
socialInsurance|التأمين الاجتماعى|number
furniture|بدل أثاث|number
tax|الضريبة|number
childEducation|بدل تعليم الطفل|number
otherDeductions|استقطاعات أخرى|number
otherAllowances|بدلات أخرى|number
bonus|علاوة|number`],
];
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const blank = { nationality: 'مصرى', active: true, daysOff: [5] as number[] };

export default function EmployeeFile() {
  const [lk, setLk] = useState<any>({ departments: [], positions: [], leavePlans: [], employees: [] });
  const [id, setId] = useState('');
  const [d, setD] = useState<any>(blank);
  const [msg, setMsg] = useState('');

  const fail = (e: any) => setMsg(String(e.response?.data?.message ?? e.message));
  const loadLookups = () => api.get('/employee-file/lookups').then((r) => setLk(r.data)).catch(fail);
  useEffect(() => { loadLookups(); }, []);

  function open(next: string) {
    setId(next); setMsg(''); setD(blank);
    if (next) api.get(`/employee-file/${next}`).then((r) => setD({ daysOff: [5], ...r.data })).catch(fail);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = id
        ? await api.put(`/employee-file/${id}`, { data: d })
        : await api.post('/employee-file', { data: d });
      setId(res.data.id); setMsg('تم الحفظ'); loadLookups();
    } catch (err) { fail(err); }
  }

  const field = (line: string) => {
    const [key, label, type = 'text'] = line.split('|');
    const required = label.endsWith('*');
    const set = (v: any) => setD((old: any) => {
      const next = { ...old, [key]: v };
      // الاسم الإنجليزي بيتكتب من العربي، إلا لو المستخدم عدّله بإيده
      if (/^(first|middle|last|family)Ar$/.test(key)) {
        const en = key.replace(/Ar$/, 'En');
        if (!old[en] || old[en] === translit(old[key] ?? '')) next[en] = translit(v);
      }
      return next;
    });
    const common = { required, value: d[key] ?? '', onChange: (e: any) => set(e.target.value) };
    let options: [string, string][] | null = null;
    if (type.includes(',')) options = type.split(',').map((o) => [o, o]);
    if (type === 'employees') {
      options = [['none', 'لا يوجد'], ...lk.employees.filter((x: any) => x.id !== id).map((x: any) => [x.id, `${x.code} - ${x.fullName}`] as [string, string])];
    } else if (lk[type]) options = lk[type].map((o: string) => [o, o]);
    return (
      // أسماء العربي تبدأ سطر جديد، والإنجليزي سطر تحتها
      <label key={key} style={{ display: 'grid', gap: 4, gridColumnStart: key === 'firstAr' || key === 'firstEn' ? 1 : undefined }}>
        {label}
        {type === 'nationality' ? (
          <NationalitySelect {...common} />
        ) : options ? (
          <select {...common}><option value="">اختر</option>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        ) : type === 'check' ? (
          <input type="checkbox" checked={!!d[key]} onChange={(e) => set(e.target.checked)} />
        ) : (
          <input type={type} step="any" dir={key.endsWith('En') ? 'ltr' : undefined} {...common} />
        )}
      </label>
    );
  };

  return (
    <main dir="rtl" style={{ padding: 24 }}>
      <Link to="/">الرئيسية</Link>
      <h2>ملف الموظف</h2>
      <select value={id} onChange={(e) => open(e.target.value)}>
        <option value="">+ موظف جديد</option>
        {lk.employees.map((x: any) => <option key={x.id} value={x.id}>{x.code} - {x.fullName}</option>)}
      </select>
      <form onSubmit={save}>
        {SECTIONS.map(([title, lines]) => (
          <fieldset key={title} style={{ marginTop: 16, display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
            <legend>{title}</legend>
            {lines.split('\n').map(field)}
          </fieldset>
        ))}
        <fieldset style={{ marginTop: 16 }}>
          <legend>الأجازات الأسبوعية</legend>
          {DAYS.map((name, i) => (
            <label key={name} style={{ marginInlineEnd: 16 }}>
              <input type="checkbox" checked={(d.daysOff ?? []).includes(i)}
                onChange={(e) => setD({ ...d, daysOff: e.target.checked ? [...(d.daysOff ?? []), i] : d.daysOff.filter((x: number) => x !== i) })} /> {name}
            </label>
          ))}
        </fieldset>
        <label><input type="checkbox" checked={d.active !== false} onChange={(e) => setD({ ...d, active: e.target.checked })} /> الحالة: نشط</label>
        <p><button type="submit">حفظ</button> {msg}</p>
      </form>
    </main>
  );
}
