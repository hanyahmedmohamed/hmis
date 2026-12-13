import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from './AuthContext';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Patients from './pages/Patients';
import Doctors from './pages/Doctors';
import Appointments from './pages/Appointments';
import Invoices from './pages/Invoices';
import Audit from './pages/Audit';
import Wards from './pages/Wards';
import Pharmacy from './pages/Pharmacy';  
import Lab from './pages/Lab';
import BloodBank from './pages/BloodBank';
import Surgery from './pages/Surgery';
import Reports from './pages/Reports';

function Protected({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<Protected><Dashboard /></Protected>} />
          <Route path="/patients" element={<Protected><Patients /></Protected>} />
          <Route path="/doctors" element={<Protected><Doctors /></Protected>} />
          <Route path="/appointments" element={<Protected><Appointments /></Protected>} />
          <Route path="/invoices" element={<Protected><Invoices /></Protected>} />
          <Route path="/audit" element={<Protected><Audit /></Protected>} />
          <Route path="/wards" element={<Protected><Wards /></Protected>} />
          <Route path="/pharmacy" element={<Protected><Pharmacy /></Protected>} />
          <Route path="/lab" element={<Protected><Lab /></Protected>} />
          <Route path="/surgery" element={<Protected><Surgery /></Protected>} />
          <Route path="/reports" element={<Protected><Reports /></Protected>} />
  <Route path="/bloodbank" element={<Protected><BloodBank /></Protected>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}