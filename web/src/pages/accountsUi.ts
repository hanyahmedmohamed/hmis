export const box = { background: 'white', padding: 20, borderRadius: 12 } as const;
export const input = { padding: 8, width: '100%', boxSizing: 'border-box' } as const;
export const button = { padding: '8px 20px', background: '#2563eb', color: 'white', border: 'none', borderRadius: 6, cursor: 'pointer' } as const;
export const page = { minHeight: '100vh', background: '#f1f5f9', color: '#0f172a' } as const;
export const header = { background: '#2563eb', color: 'white', padding: '14px 24px', display: 'flex', justifyContent: 'space-between' } as const;
export const cell = { padding: 8, borderBottom: '1px solid #e2e8f0', textAlign: 'start' } as const;

export function errMsg(err: unknown) {
  const m = (err as { response?: { data?: { message?: string | string[] } } }).response?.data?.message;
  return Array.isArray(m) ? m.join(' - ') : (m ?? 'حصل خطأ');
}
