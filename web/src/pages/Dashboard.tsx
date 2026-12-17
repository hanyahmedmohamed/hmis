import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';

const roleNames: Record<string, string> = {
  admin: 'مدير النظام',
  doctor: 'طبيب',
  nurse: 'ممرض/ة',
  receptionist: 'موظف استقبال',
  pharmacist: 'صيدلي',
  lab_tech: 'فني معمل',
  radiologist: 'أخصائي أشعة',
  blood_bank: 'فني بنك الدم',
};

export default function Dashboard() {
  const { user, logout, can } = useAuth();
const canAttendance = ['attendance.view', 'attendance.record', 'attendance.edit', 'overtime.approve'].some(can);

  return (
    <div
      dir="rtl"
      style={{ fontFamily: 'sans-serif', minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' }}
    >
      <header
        style={{
          background: '#2563eb',
          color: 'white',
          padding: '14px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <strong>نظام إدارة المستشفى</strong>
        <button
          onClick={logout}
          style={{
            background: 'white',
            color: '#2563eb',
            border: 'none',
            borderRadius: 6,
            padding: '6px 14px',
            cursor: 'pointer',
          }}
        >
          تسجيل خروج
        </button>
      </header>

      <main style={{ padding: 24 }}>
        <h2>أهلاً، {user?.fullName}</h2>
        <p>الدور: {roleNames[user?.role ?? ''] ?? user?.role}</p>
        <p>البريد: {user?.email}</p>
        {canAttendance && (
          <p>
            <Link to="/attendance">الحضور والانصراف ←</Link>
          </p>
        )}
        {(can('employees.manage') || can('schedule.manage')) && (
          <p>
            <Link to="/employees">الموظفين والورديات ←</Link>
          </p>
        )}
        {user?.role === 'admin' && (
          <p>
            <Link to="/permissions">إدارة الصلاحيات ←</Link>
          </p>
        )}
        {can('payroll.manage') && <p><Link to="/payroll">المرتبات ←</Link></p>}
        {(user?.role === 'admin' || user?.role === 'receptionist') && <p><Link to="/insurance">التأمين ←</Link></p>}
        {can('inventory.manage') && <p><Link to="/inventory">المخازن والمشتريات ←</Link></p>}
        {(can('inventory.manage') || can('purchase.approve')) && <p><Link to="/purchases">أوامر الشراء ←</Link></p>}
        <p><Link to="/visits">العيادات والطوارئ ←</Link></p>
        {can('accounts.manage') && <p><Link to="/accounts">الحسابات ←</Link></p>}
        <p>
          <Link to="/patients">إدارة المرضى ←</Link>
        </p>
                <p>
          <Link to="/doctors">الأطباء ←</Link>
        </p>
                <p>
          <Link to="/appointments">المواعيد ←</Link>
        </p>
                <p>
          <Link to="/invoices">الفواتير ←</Link>
        </p>
        <p>
          <Link to="/pharmacy">الصيدلية ←</Link>
        </p>
                <p>
          <Link to="/lab">المعمل ←</Link>
        </p>
         <p>
          <Link to="/radiology">الأشعة ←</Link>
        </p>
                <p>
          <Link to="/bloodbank">بنك الدم ←</Link>
        </p>
         <p>
          <Link to="/surgery">غرف العمليات ←</Link>
        </p>
        {user?.role === 'admin' && (
          <p>
            <Link to="/reports">التقارير ←</Link>
          </p>
        )}
      </main>
    </div>
  );
}






