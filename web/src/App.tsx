import EmployeeFile from './pages/EmployeeFile';
import Hr from './pages/Hr';
import './lang';
import RefList, { RefMenu } from './pages/RefLists';
import PricingUpload from './pages/PricingUpload';
import { NameList, StoreFinancial, StoreItems, SupplierItems } from './pages/ItemSetup';
import Categories from './pages/Categories';
import Catalog from './pages/Catalog';
import Companies from './pages/Companies';
import { PatientReturns, SuggestedPurchases } from './pages/StockExtras';
import Prices from './pages/Prices';
import Accounts from './pages/Accounts';
import Visits from './pages/Visits';
import Purchases from './pages/Purchases';
import Inventory from './pages/Inventory';
import Claims from './pages/Claims';
import Insurance from './pages/Insurance';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { canOpen } from './screens';
import Finance from './pages/Finance';
import EInvoice from './pages/EInvoice';
import BudgetCollection from './pages/BudgetCollection';
import PostPharmacy from './pages/PostPharmacy';
import PostDoctorFees from './pages/PostDoctorFees';
import PostTreasury from './pages/PostTreasury';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from './AuthContext';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Patients from './pages/Patients';
import FinancialReports from './pages/FinancialReports';
import PatientReports from './pages/PatientReports';
import Doctors from './pages/Doctors';
import Appointments from './pages/Appointments';
import Invoices from './pages/Invoices';
import Audit from './pages/Audit';
import Wards from './pages/Wards';
import Rooms from './pages/Rooms';
import Pharmacy from './pages/Pharmacy';
import Lab from './pages/Lab';
import Radiology from './pages/Radiology';
import BloodBank from './pages/BloodBank';
import Surgery from './pages/Surgery';
import Reports from './pages/Reports';
import Attendance from './pages/Attendance';
import Permissions from './pages/Permissions';
import Users from './pages/Users';
import MyPage from './pages/MyPage';
import UserGroups from './pages/UserGroups';
import Payroll from './pages/Payroll';
import Employees from './pages/Employees';
import AttendanceReport from './pages/AttendanceReport';
import Stores from './pages/Stores';
import Items from './pages/Items';
import Issues from './pages/Issues';
import StorePermissions from './pages/StorePermissions';
import PurchaseRequests from './pages/PurchaseRequests';
import PricingTiers from './pages/PricingTiers';
import PurchaseOrders from './pages/PurchaseOrders';
import Returns from './pages/Returns';
import StockMenu from './pages/StockMenu';
import Consignments from './pages/Consignments';
import Custody from './pages/Custody';
import StockReports from './pages/StockReports';
import Adjustments from './pages/Adjustments';
import SupplierAccounts from './pages/SupplierAccounts';
import PatientOrders from './pages/PatientOrders';
import PatientDispense from './pages/PatientDispense';
import ItemsImport from './pages/ItemsImport';
import GoodsVoucher from './pages/GoodsVoucher';
import Suppliers from './pages/Suppliers';
import IssuesDispense from './pages/IssuesDispense';
import Clinics from './pages/Clinics';
import VisitClasses from './pages/VisitClasses';
import Charges from './pages/Charges';
import Cancellations from './pages/Cancellations';
import { CashierIn, CashierOut } from './pages/Cashier';
import Discharge from './pages/Discharge';
import FinanceSetup from './pages/FinanceSetup';
import { VisitDesk, Followups, DoctorLeaves, StayReservations, Discounts, Approvals } from './pages/Desk';
import SurgeryRegistration from './pages/SurgeryRegistration';

function Protected({
  children,
  any,
  adminOnly,
}: {
  children: ReactNode;
  any?: string[];
  adminOnly?: boolean;
}) {
  const { user, ready, can } = useAuth();
  const { pathname } = useLocation();
  if (!user) return <Navigate to="/login" replace />;
  if (!ready) return <p style={{ padding: 24 }}>جارٍ التحميل...</p>;
  if (adminOnly && user.role !== 'admin') return <Navigate to="/" replace />;
  if (any && !any.some(can)) return <Navigate to="/" replace />;
  if (!canOpen(pathname, can)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export const attendancePerms = [
  'attendance.view',
  'attendance.record',
  'attendance.edit',
  'overtime.approve',
];

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/finance" element={<Protected><Finance /></Protected>} />
          <Route path="/finance/post-treasury" element={<Protected><PostTreasury /></Protected>} />
          <Route path="/finance/post-pharmacy" element={<Protected><PostPharmacy /></Protected>} />
          <Route path="/finance/post-doctor-fees" element={<Protected><PostDoctorFees /></Protected>} />
          <Route path="/finance/budget-collection" element={<Protected><BudgetCollection /></Protected>} />
          <Route path="/finance/e-invoice" element={<Protected><EInvoice /></Protected>} />
          <Route path="/finance/:type" element={<Protected><Finance /></Protected>} />
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<Protected><Dashboard /></Protected>} />
          <Route path="/patients" element={<Protected><Patients /></Protected>} />
          <Route path="/doctors" element={<Protected><Doctors /></Protected>} />
          <Route path="/appointments" element={<Protected><Appointments /></Protected>} />
          <Route path="/invoices" element={<Protected><Invoices /></Protected>} />
          
          <Route path="/surgery-admission" element={<Protected><SurgeryRegistration /></Protected>} />
          <Route path="/wards" element={<Protected><Wards /></Protected>} />
          <Route path="/rooms" element={<Protected adminOnly><Rooms /></Protected>} />
          <Route path="/pharmacy" element={<Protected><Pharmacy /></Protected>} />
          <Route path="/lab" element={<Protected><Lab /></Protected>} />
          <Route path="/radiology" element={<Protected><Radiology /></Protected>} />
          <Route path="/surgery" element={<Protected><Surgery /></Protected>} />
        
          <Route path="/bloodbank" element={<Protected><BloodBank /></Protected>} />
          <Route path="/attendance" element={<Protected any={attendancePerms}><Attendance /></Protected>} />
          <Route path="/my" element={<Protected><MyPage /></Protected>} />
          <Route path="/users" element={<Protected adminOnly><Users /></Protected>} />
          <Route path="/user-groups" element={<Protected adminOnly><UserGroups /></Protected>} />
          <Route path="/permissions" element={<Protected adminOnly><Permissions /></Protected>} />
          <Route path="/attendance/report" element={<Protected any={['attendance.view', 'overtime.approve']}><AttendanceReport /></Protected>} />
          <Route path="/employees" element={<Protected any={['employees.manage', 'schedule.manage']}><Employees /></Protected>} />
          <Route path="/employee-file" element={<Protected any={['employees.manage']}><EmployeeFile /></Protected>} />
          <Route path="/hr/:type" element={<Protected any={['employees.manage']}><Hr /></Protected>} />
          <Route path="/payroll" element={<Protected any={['payroll.manage']}><Payroll /></Protected>} />
          <Route path="/insurance" element={<Protected><Insurance /></Protected>} />
          <Route path="/claims" element={<Protected><Claims /></Protected>} />
          <Route path="/inventory" element={<Protected any={['inventory.manage']}><Inventory /></Protected>} />
          <Route path="/purchases" element={<Protected any={['inventory.manage', 'purchase.approve']}><Purchases /></Protected>} />
          <Route path="/visits" element={<Protected><Visits /></Protected>} />
          <Route path="/accounts" element={<Protected any={['accounts.manage']}><Accounts /></Protected>} />
          <Route path="/prices" element={<Protected><Prices /></Protected>} />
          <Route path="/companies" element={<Protected any={['prices.manage']}><Companies /></Protected>} />
          <Route path="/catalog" element={<Protected any={['prices.manage']}><Catalog /></Protected>} />
           <Route path="/categories" element={<Protected any={['prices.manage']}><Categories /></Protected>} />
          <Route path="/stores" element={<Protected><Stores /></Protected>} />
          <Route path="/items" element={<Protected any={['inventory.manage']}><Items /></Protected>} />
<Route path="/issues" element={<Protected><Issues /></Protected>} />
<Route path="/store-permissions" element={<Protected adminOnly><StorePermissions /></Protected>} />
<Route path="/purchase-requests" element={<Protected><PurchaseRequests /></Protected>} />
<Route path="/pricing-tiers" element={<Protected any={['accounts.manage', 'inventory.manage']}><PricingTiers /></Protected>} />
<Route path="/purchase-orders" element={<Protected><PurchaseOrders /></Protected>} />
<Route path="/returns" element={<Protected><Returns /></Protected>} />
<Route path="/patient-returns" element={<Protected><PatientReturns /></Protected>} />
<Route path="/suggested-purchases" element={<Protected><SuggestedPurchases /></Protected>} />
<Route path="/cancellations" element={<Protected><Cancellations /></Protected>} />
<Route path="/cashier-out" element={<Protected><CashierOut /></Protected>} />
<Route path="/cashier-in" element={<Protected><CashierIn /></Protected>} />
<Route path="/discharge" element={<Protected><Discharge /></Protected>} />
<Route path="/visit-desk" element={<Protected><VisitDesk /></Protected>} />
<Route path="/followups" element={<Protected><Followups /></Protected>} />
<Route path="/doctor-leaves" element={<Protected><DoctorLeaves /></Protected>} />
<Route path="/stay-reservations" element={<Protected><StayReservations /></Protected>} />
<Route path="/discounts" element={<Protected><Discounts /></Protected>} />
<Route path="/approvals" element={<Protected><Approvals /></Protected>} />
<Route path="/fin-accounts" element={<Protected><FinanceSetup key="accounts" kind="accounts" /></Protected>} />
<Route path="/cost-centers" element={<Protected><FinanceSetup key="cost-centers" kind="cost-centers" /></Protected>} />
<Route path="/banks" element={<Protected><FinanceSetup key="banks" kind="banks" /></Protected>} />
<Route path="/eta-codes" element={<Protected><FinanceSetup key="eta-codes" kind="eta-codes" /></Protected>} />
<Route path="/deduction-accounts" element={<Protected><FinanceSetup key="deductions" kind="deductions" /></Protected>} />
<Route path="/expense-accounts" element={<Protected><FinanceSetup key="expense-accounts" kind="expense-accounts" /></Protected>} />
<Route path="/consignments" element={<Protected><Consignments /></Protected>} />
          <Route path="/custody" element={<Protected><Custody /></Protected>} />
<Route path="/item-financial-categories" element={<Protected><NameList key="financial" kind="financial" /></Protected>} />
<Route path="/item-categories" element={<Protected><NameList key="categories" kind="categories" /></Protected>} />
<Route path="/item-pricing-categories" element={<Protected><NameList key="pricing" kind="pricing" /></Protected>} />
<Route path="/item-units" element={<Protected><NameList key="unit" kind="unit" /></Protected>} />
<Route path="/store-items" element={<Protected><StoreItems /></Protected>} />
<Route path="/supplier-items" element={<Protected><SupplierItems key="items" view="items" /></Protected>} />
<Route path="/purchase-prices" element={<Protected><SupplierItems key="prices" view="prices" /></Protected>} />
<Route path="/manufacturers" element={<Protected><NameList key="manufacturer" kind="manufacturer" /></Protected>} />
<Route path="/store-financial" element={<Protected><StoreFinancial /></Protected>} />
<Route path="/setup" element={<Protected><RefMenu /></Protected>} />
<Route path="/setup/:kind" element={<Protected><RefList /></Protected>} />
<Route path="/pricing-upload" element={<Protected any={['prices.manage']}><PricingUpload /></Protected>} />
<Route path="/stock" element={<Protected><StockMenu /></Protected>} />
<Route path="/stock-reports" element={<Protected><StockReports /></Protected>} />
<Route path="/adjustments" element={<Protected><Adjustments /></Protected>} />
<Route path="/supplier-accounts" element={<Protected any={['accounts.manage']}><SupplierAccounts /></Protected>} />
<Route path="/orders-out" element={<Protected><PatientOrders kind="outpatient" /></Protected>} />
<Route path="/orders-in" element={<Protected><PatientOrders kind="inpatient" /></Protected>} />
<Route path="/items-import" element={<Protected><ItemsImport /></Protected>} />
<Route path="/goods-voucher" element={<Protected><GoodsVoucher /></Protected>} />
<Route path="/suppliers" element={<Protected any={['inventory.manage']}><Suppliers /></Protected>} />
<Route path="/dispense" element={<Protected><PatientDispense /></Protected>} />
<Route path="/issues-dispense" element={<Protected><IssuesDispense /></Protected>} />
<Route path="/visit-classes" element={<Protected any={['prices.manage']}><VisitClasses /></Protected>} />
<Route path="/clinics" element={<Protected><Clinics /></Protected>} />
<Route path="/charges-out" element={<Protected><Charges kind="outpatient" /></Protected>} />
<Route path="/charges-in" element={<Protected><Charges kind="inpatient" /></Protected>} />
<Route path="/reports" element={<Protected adminOnly><Reports /></Protected>} />
<Route path="/patient-reports" element={<Protected><PatientReports /></Protected>} />
<Route path="/financial-reports" element={<Protected any={['accounts.manage']}><FinancialReports /></Protected>} />
<Route path="/audit" element={<Protected adminOnly><Audit /></Protected>} />


          <Route path="*" element={<Navigate to="/" replace />} />
       
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}













