// شاشات مفتوحة أو ليها حماية خاصة (للأدمن)
const EXEMPT = ['/', '/stock', '/setup', '/permissions', '/users', '/my', '/user-groups', '/store-permissions', '/reports', '/audit'];

export function canOpen(path: string, can: (p: string) => boolean) {
  const clean = path.replace(/\/+$/, '') || '/';
  if (clean === '/finance/post-treasury') return can('screen.post-treasury');
  if (clean === '/finance/post-pharmacy') return can('screen.post-pharmacy');
  if (clean === '/finance/budget-collection') return can('screen.budget-collection');
  if (clean === '/finance' || clean.startsWith('/finance/')) return can('screen.finance');
  if (clean === '/surgery-admission') return can('screen.wards');
  return EXEMPT.includes(clean) || can(clean.startsWith('/hr/') ? 'screen.hr' : `screen.${clean.slice(1).replace(/\//g, '-')}`);
}
