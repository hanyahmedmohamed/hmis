import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { api } from './api';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  permissions: string[];
  ready: boolean;
  can: (permission: string) => boolean;
  roles: string[];
  hasRole: (...wanted: string[]) => boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const saved = localStorage.getItem('user');
      return saved ? (JSON.parse(saved) as AuthUser) : null;
    } catch {
      return null;
    }
  });
  const [permissions, setPermissions] = useState<string[]>([]);
  const [serverRoles, setRoles] = useState<string[]>([]);
  const [ready, setReady] = useState(!user);

  // الصلاحيات بتتقرا من السيرفر (auth/me) عند الدخول وعند فتح الصفحة
  useEffect(() => {
    if (!user) {
      setPermissions([]);
      setRoles([]);
      setReady(true);
      return;
    }
    let cancelled = false;
    setReady(false);
    api
      .get('/auth/me')
      .then((r) => {
        if (!cancelled) {
          setPermissions(r.data.permissions ?? []);
          setRoles(r.data.roles ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) setPermissions([]);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  async function login(username: string, password: string) {
    const res = await api.post('/auth/login', { username, password });
    localStorage.setItem('token', res.data.accessToken);
    localStorage.setItem('refreshToken', res.data.refreshToken);
    localStorage.setItem('user', JSON.stringify(res.data.user));
    setUser(res.data.user);
  }

  function logout() {
    api.post('/auth/logout').catch(() => undefined);
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('user');
    setUser(null);
  }

  // الأدمن عدّى كل اختبارات الصلاحيات في الباك إند، فبنعامله كده في الواجهة
  const can = (p: string) => user?.role === 'admin' || permissions.includes(p);

  const roles = serverRoles.length ? serverRoles : user ? [user.role] : [];
  const hasRole = (...wanted: string[]) => wanted.some((r) => roles.includes(r));

  return (
    <AuthContext.Provider value={{ user, permissions, ready, can, roles, hasRole, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}