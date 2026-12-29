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
  'screen.item-financial-categories': 'شاشة: الفئات المالية للأصناف',
  'screen.item-categories': 'شاشة: فئات الأصناف',
  'screen.item-pricing-categories': 'شاشة: فئات التسعير للأصناف',
  'screen.setup-countries': 'شاشة: البلدان',
  'screen.setup-nationalities': 'شاشة: الجنسيات',
  'screen.setup-currencies': 'شاشة: العملات',
  'screen.setup-departments': 'شاشة: الأقسام',
  'screen.setup-symptoms': 'شاشة: الأعراض',
  'screen.setup-diagnoses': 'شاشة: التشخيص',
  'screen.setup-body-parts': 'شاشة: أجزاء جسم الإنسان',
  'screen.setup-joints': 'شاشة: مفاصل الجسم',
  'screen.setup-visit-types': 'شاشة: أنواع الزيارات',
  'screen.setup-referrals': 'شاشة: الإحالات',
  'screen.setup-payment-methods': 'شاشة: طرق الدفع',
  'screen.setup-lab-samples': 'شاشة: عينات المختبر الطبي',
  'screen.setup-lab-units': 'شاشة: الوحدات المعملية',
  'screen.setup-devices': 'شاشة: الأجهزة',
  'screen.setup-fingerprint-devices': 'شاشة: آلات بصمات الأصابع',
  'screen.pricing-upload': 'شاشة: تحميل تسعير الخدمات',
  'screen.item-units': 'شاشة: وحدات الأصناف',
  'screen.store-items': 'شاشة: أصناف المخازن الفرعية',
  'screen.supplier-items': 'شاشة: الأدوية / الأصناف الموردة',
  'screen.purchase-prices': 'شاشة: سعر الشراء للأصناف',
  'screen.manufacturers': 'شاشة: الشركات المُصنعة',
  'screen.store-financial': 'شاشة: التصنيف المالي للمخازن الرئيسية',
  'screen.finance': 'شاشة: المالية',
  'screen.patient-reports': 'شاشة: تقارير المرضى',
  'screen.financial-reports': 'شاشة: التقارير المالية',
  'screen.accounts': 'شاشة: الحسابات',
  'screen.adjustments': 'شاشة: التسويات والجرد',
  'screen.appointments': 'شاشة: المواعيد',
  'screen.attendance': 'شاشة: الحضور والانصراف',
  'screen.attendance-report': 'شاشة: تقرير الحضور',
  'screen.bloodbank': 'شاشة: بنك الدم',
  'screen.catalog': 'شاشة: دليل الخدمات',
  'screen.categories': 'شاشة: أقسام الخدمات',
  'screen.claims': 'شاشة: مطالبات التأمين',
  'screen.companies': 'شاشة: الشركات',
  'screen.dispense': 'شاشة: صرف للمرضى',
  'screen.doctors': 'شاشة: الأطباء',
  'screen.employees': 'شاشة: الموظفين والورديات',
  'screen.insurance': 'شاشة: التأمين',
  'screen.inventory': 'شاشة: سجل حركات المخزن السابقة',
  'screen.invoices': 'شاشة: الفواتير',
  'screen.issues': 'شاشة: طلب صرف (مخزن / إدارة)',
  'screen.issues-dispense': 'شاشة: صرف أذونات المخازن',
  'screen.items': 'شاشة: الأصناف والتصنيفات وإضافة رصيد',
  'screen.lab': 'شاشة: المعمل',
  'screen.orders-in': 'شاشة: طلبات المقيمين',
  'screen.orders-out': 'شاشة: طلبات العيادات الخارجية',
  'screen.patients': 'شاشة: المرضى',
  'screen.payroll': 'شاشة: المرتبات',
  'screen.pharmacy': 'شاشة: الصيدلية',
  'screen.prices': 'شاشة: قوائم الأسعار',
  'screen.pricing-tiers': 'شاشة: شرائح تسعير المستلزمات',
  'screen.purchase-orders': 'شاشة: أوامر التوريد والاستلام واعتماد الحسابات',
  'screen.purchase-requests': 'شاشة: طلبات الشراء والاعتماد',
  'screen.purchases': 'شاشة: أوامر الشراء السابقة',
  'screen.radiology': 'شاشة: الأشعة',
  'screen.returns': 'شاشة: الارتجاع',
  'screen.stock-reports': 'شاشة: تقارير المخازن',
  'screen.stores': 'شاشة: المخازن والأرصدة والتحويلات',
  'screen.supplier-accounts': 'شاشة: حسابات الموردين والدفعات',
  'screen.surgery': 'شاشة: العمليات',
  'screen.visits': 'شاشة: العيادات والطوارئ',
  'screen.visit-classes': 'شاشة: كشوفات العيادات وأسعارها',
  'screen.wards': 'شاشة: الأقسام والأسرّة',
  'screen.employee-file': 'شاشة: ملف الموظف',
  'screen.hr': 'شاشة: حركات شؤون الموظفين',
  'screen.patient-returns': 'شاشة: مرتجعات المرضى الداخلي',
  'screen.suggested-purchases': 'شاشة: طلبات شراء مقترحة',
  'screen.consignments': 'شاشة: الأمانات',
  'screen.custody': 'شاشة: عهد الأطباء',
  'screen.items-import': 'شاشة: استيراد الأصناف',
  'screen.goods-voucher': 'شاشة: إذن إضافة خارجي',
  'screen.suppliers': 'شاشة: الموردين',
  'screen.clinics': 'شاشة: العيادات وجداول الأطباء',
  'screen.charges-out': 'شاشة: حساب مريض — الخارجي',
  'screen.charges-in': 'شاشة: حساب مريض — الداخلي',
  'screen.cancellations': 'شاشة: الإلغاء والمستردات',
  'screen.cashier-out': 'شاشة: خزينة المرضى الخارجي',
  'screen.cashier-in': 'شاشة: خزينة المرضى الداخلي',
  'screen.fin-accounts': 'شاشة: دليل الحسابات',
  'screen.cost-centers': 'شاشة: مراكز التكلفة',
  'screen.banks': 'شاشة: البنوك',
  'screen.eta-codes': 'شاشة: أكواد الفاتورة الإلكترونية',
  'screen.deduction-accounts': 'شاشة: حسابات الاستقطاعات',
  'screen.expense-accounts': 'شاشة: حسابات المصروفات',
  'screen.discharge': 'شاشة: أمر الخروج والاعتمادات',
  'screen.visit-desk': 'شاشة: الزيارات غير المغلقة',
  'screen.followups': 'شاشة: تسجيل المتابعات',
  'screen.doctor-leaves': 'شاشة: اعتذارات الأطباء',
  'screen.stay-reservations': 'شاشة: حجز إقامة رعاية',
  'screen.discounts': 'شاشة: خصومات المرضى',
  'screen.edit-copay': 'تعديل تحمّل المريض وتحديث التعاقد',
  'screen.approvals': 'شاشة: الموافقة على الخدمات',
  'screen.clear-nursing': 'اعتماد خروج: التمريض',
  'screen.clear-pharmacy': 'اعتماد خروج: الصيدلية',
  'screen.clear-lab': 'اعتماد خروج: المعمل',
  'screen.clear-radiology': 'اعتماد خروج: الأشعة',
  'screen.clear-accounts': 'اعتماد خروج: الحسابات',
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