import { hrTypes } from './hrTypes';
import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { canOpen } from '../screens';

type LinkItem = [to: string, label: string, show?: boolean];

export default function Dashboard() {
  const { user, logout, can, hasRole } = useAuth();
  const admin = user?.role === 'admin';
  const desk = admin || hasRole('receptionist');
  const any = (...p: string[]) => p.some(can);

  const groups: [string, LinkItem[]][] = [
    [
      'المرضى والعيادات',
      [
        ['/patients', 'المرضى'],
        ['/patient-reports', 'تقارير المرضى'],
        ['/visits', 'العيادات والطوارئ'],
        ['/appointments', 'المواعيد'],
        ['/doctors', 'الأطباء'],
        ['/wards', 'الأقسام والأسرّة'],
        ['/surgery-admission', 'تسجيل عملية'],
        ['/clinics', 'العيادات وجداول الأطباء'],
      ],
    ],
    [
      'الخدمات الطبية',
      [
        ['/pharmacy', 'الصيدلية'],
        ['/lab', 'المعمل'],
        ['/radiology', 'الأشعة'],
        ['/bloodbank', 'بنك الدم'],
        ['/surgery', 'العمليات'],
      ],
    ],
    [
      'طلبات وصرف المرضى',
      [
        ['/orders-out', 'طلبات العيادات الخارجية'],
        ['/charges-out', 'حساب مريض — الخارجي'],
        ['/charges-in', 'حساب مريض — الداخلي'],
        ['/cancellations', 'الإلغاء والمستردات'],
        ['/cashier-out', 'خزينة المرضى الخارجي'],
        ['/cashier-in', 'خزينة المرضى الداخلي'],
        ['/discharge', 'أمر الخروج واعتمادات الإدارات'],
        ['/visit-desk', 'الزيارات غير المغلقة'],
        ['/followups', 'تسجيل المتابعات'],
        ['/doctor-leaves', 'اعتذارات الأطباء'],
        ['/stay-reservations', 'حجز إقامة رعاية'],
        ['/discounts', 'خصومات المرضى'],
        ['/approvals', 'الموافقة على الخدمات'],
        ['/orders-in', 'طلبات المقيمين'],
        ['/dispense', 'صرف للمرضى'],
        ['/issues-dispense', 'صرف أذونات المخازن'],
      ],
    ],
    [
      'المالية',
      [
        ['/invoices', 'الفواتير'],
        ['/insurance', 'التأمين', desk],
        ['/claims', 'مطالبات التأمين', desk],
        ['/accounts', 'الحسابات', can('accounts.manage')],
        ['/finance', 'المالية', can('accounts.manage')],
        ['/fin-accounts', 'دليل الحسابات'],
        ['/finance/budget-collection', 'الميزانية والتحصيل'],
        ['/finance/post-pharmacy', 'ترحيل قيود الصيدلية'],
        ['/finance/post-treasury', 'ترحيل قيود الخزينة'],
        ['/cost-centers', 'مراكز التكلفة'],
        ['/banks', 'البنوك'],
        ['/eta-codes', 'أكواد الفاتورة الإلكترونية'],
        ['/deduction-accounts', 'حسابات الاستقطاعات'],
        ['/expense-accounts', 'حسابات المصروفات'],
        ['/finance/close-period', 'الفترات المالية', can('accounts.manage')],
        ['/financial-reports', 'التقارير المالية', can('accounts.manage')],
        ['/payroll', 'المرتبات', can('payroll.manage')],
        ['/categories', 'أقسام الخدمات', can('prices.manage')],
        ['/catalog', 'دليل الخدمات', can('prices.manage')],
        ['/prices', 'قوائم الأسعار', can('prices.manage')],
        ['/visit-classes', 'كشوفات العيادات وأسعارها', can('prices.manage')],
        ['/companies', 'الشركات', can('prices.manage')],
      ],
    ],
    [
      'المخازن والمشتريات',
      [
        ['/stock', 'المخازن والمشتريات'],
        ['/setup', 'البيانات الأساسية'],
        ['/pricing-upload', 'تحميل تسعير الخدمات', can('prices.manage')],
      ],
    ],
    [
      'الموظفين',
      [
        ['/users', 'المستخدمين', admin],
        ['/user-groups', 'مجموعات المستخدمين', admin],
        ...Object.entries(hrTypes).map(([k, v]) => [`/hr/${k}`, v.label, can('employees.manage')] as [string, string, boolean]),
        ['/employee-file', 'ملف الموظف (إضافة وتعديل)', can('employees.manage')],
        ['/hr/approvals', 'الإعتمادات', can('employees.manage')],
        ['/employees', 'الموظفين والورديات', any('employees.manage', 'schedule.manage')],
        ['/attendance', 'الحضور والانصراف', any('attendance.view', 'attendance.record', 'attendance.edit', 'overtime.approve')],
        ['/attendance/report', 'تقرير الحضور', any('attendance.view', 'overtime.approve')],
      ],
    ],
    [
      'الإدارة',
      [
        ['/reports', 'التقارير', admin],
        ['/permissions', 'الصلاحيات', admin],
        ['/store-permissions', 'صلاحيات المخازن', admin],
        ['/audit', 'سجل العمليات', admin],
      ],
    ],
  ];

  return (
    <div dir="rtl" style={{ minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}>
      <header style={{ background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' }}>
        <strong>نظام إدارة المستشفى - {user?.fullName}</strong>
        <button onClick={logout}>تسجيل خروج</button>
      </header>
      <main style={{ padding: 24, display: 'grid', gap: 20 }}>
        <Link to="/my" style={{ background: '#043b6e', color: 'white', padding: 20, borderRadius: 12, textAlign: 'center', textDecoration: 'none' }}>صفحتي (حضورى وأجازاتى وطلباتى)</Link>
        {groups.map(([title, links]) => {
          const shown = links.filter((l) => l[2] !== false && canOpen(l[0], can));
          return (
            shown.length > 0 && (
              <section key={title}>
                <h3>{title}</h3>
                <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
                  {shown.map(([to, label]) => (
                    <Link
                      key={to}
                      to={to}
                      style={{ background: 'white', padding: 20, borderRadius: 12, textDecoration: 'none', color: '#2563eb', fontWeight: 600, textAlign: 'center' }}
                    >
                      {label}
                    </Link>
                  ))}
                </div>
              </section>
            )
          );
        })}
      </main>
    </div>
  );
}