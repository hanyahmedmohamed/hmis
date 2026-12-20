import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';

const LINKS: [string, string, boolean?][] = [
  ['/stores', 'المخازن والأرصدة والتحويلات'],
  ['/items', 'الأصناف والتصنيفات وإضافة رصيد'],
  ['/issues', 'طلبات الصرف'],
  ['/returns', 'الارتجاع'],
  ['/purchase-requests', 'طلبات الشراء والاعتماد'],
  ['/purchase-orders', 'أوامر التوريد والاستلام واعتماد الحسابات'],
  ['/pricing-tiers', 'شرائح تسعير المستلزمات'],
  ['/stock-reports', 'تقارير المخازن'],
  ['/store-permissions', 'صلاحيات المخازن (للأدمن)', true],
  ['/adjustments', 'التسويات والجرد'],
  ['/supplier-accounts', 'حسابات الموردين والدفعات'],
  ['/orders-out', 'الصرف للمرضى — الخارجي'],
  ['/orders-in', 'الصرف للمرضى — الداخلي'],
  ['/orders-out', 'أوردر مريض — الخارجي'],
  ['/orders-in', 'أوردر مريض — الداخلي'],
  ['/dispense', 'صرف أوردرات المرضى (صيدلية / مخزن)'],
  ['/issues', 'طلب صرف (مخزن / إدارة)'],
  ['/issues-dispense', 'صرف الطلبات (مخازن / إدارات)'],
  
];

export default function StockMenu() {
  const { user } = useAuth();
  return (
    <div dir="rtl" style={{ fontFamily: 'sans-serif', padding: 24 }}>
      <Link to="/">الرئيسية</Link>
      <h2>المخازن والمشتريات</h2>
      <ul style={{ lineHeight: 2.2, fontSize: 18 }}>
        {LINKS.filter(([, , adminOnly]) => !adminOnly || user?.role === 'admin').map(([to, label]) => (
          <li key={to}><Link to={to}>{label}</Link></li>
        ))}
      </ul>
    </div>
  );
}