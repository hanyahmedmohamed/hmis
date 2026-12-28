import { Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import { canOpen } from '../screens';

type LinkItem = [to: string, label: string, show?: boolean];

export default function StockMenu() {
  const { user, can } = useAuth();
  const admin = user?.role === 'admin';

  const groups: [string, LinkItem[]][] = [
    [
      'المخازن والأرصدة',
      [
        ['/stores', 'المخازن والأرصدة والتحويلات'],
        ['/items', 'الأصناف والتصنيفات وإضافة رصيد', admin || can('inventory.manage')],
        ['/adjustments', 'التسويات والجرد'],
        ['/stock-reports', 'تقارير المخازن'],
        ['/inventory', 'سجل حركات المخزن السابقة', admin || can('inventory.manage')],
      ],
    ],
    [
      'إعدادات الأصناف',
      [
        ['/item-financial-categories', 'الفئات المالية للأصناف'],
        ['/item-categories', 'فئات الأصناف'],
        ['/item-pricing-categories', 'فئات التسعير للأصناف'],
        ['/item-units', 'وحدات الأصناف'],
        ['/store-items', 'أصناف المخازن الفرعية'],
        ['/supplier-items', 'الأدوية / الأصناف الموردة'],
        ['/purchase-prices', 'سعر الشراء للأصناف'],
        ['/manufacturers', 'الشركات المُصنعة'],
        ['/store-financial', 'التصنيف المالي للمخازن الرئيسية'],
      ],
    ],
    [
      'المشتريات',
      [
        ['/purchase-requests', 'طلبات الشراء والاعتماد'],
        ['/purchase-orders', 'أوامر التوريد والاستلام واعتماد الحسابات'],
        ['/goods-voucher', 'إذن إضافة خارجي'],
        ['/suppliers', 'الموردين', admin || can('inventory.manage')],
        ['/returns', 'الارتجاع'],
        ['/purchases', 'أوامر الشراء السابقة (اعتماد واستلام المفتوح)', admin || can('inventory.manage') || can('purchase.approve')],
        ['/consignments', 'استلام ومرتجعات الأمانات'],
        ['/suggested-purchases', 'طلبات شراء مقترحة'],
        ['/pricing-tiers', 'شرائح تسعير المستلزمات', admin || can('accounts.manage') || can('inventory.manage')],
        ['/supplier-accounts', 'حسابات الموردين والدفعات', admin || can('accounts.manage')],
      ],
    ],
    [
      'الصرف بين المخازن والإدارات',
      [
        ['/issues', 'طلب صرف (مخزن / إدارة)'],
        ['/issues-dispense', 'صرف الطلبات (مخازن / إدارات)'],
      ],
    ],
    [
      'الصرف للمرضى',
      [
        ['/orders-out', 'أوردر مريض — الخارجي'],
        ['/orders-in', 'أوردر مريض — الداخلي'],
        ['/dispense', 'صرف أوردرات المرضى (صيدلية / مخزن)'],
        ['/patient-returns', 'مرتجعات المرضى الداخلي'],
        ['/custody', 'عهد الأطباء وتسويتها'],
      ],
    ],
    [
      'الإدارة',
      [['/store-permissions', 'صلاحيات المخازن', admin]],
    ],
  ];

  return (
    <div className="page" dir="rtl">
      <header className="page-top">
        <h1>المخازن والمشتريات</h1>
        <Link to="/">الرئيسية</Link>
      </header>
      {groups.map(([title, links]) => {
        const shown = links.filter((l) => l[2] !== false && canOpen(l[0], can));
        return (
          shown.length > 0 && (
            <section key={title} style={{ marginBottom: 16 }}>
              <h3 style={{ marginBottom: 4 }}>{title}</h3>
              <ul style={{ lineHeight: 2.2, fontSize: 18, margin: 0 }}>
                {shown.map(([to, label]) => (
                  <li key={to}>
                    <Link to={to}>{label}</Link>
                  </li>
                ))}
              </ul>
            </section>
          )
        );
      })}
    </div>
  );
}