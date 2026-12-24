// شاشات مفتوحة أو ليها حماية خاصة (للأدمن)
const EXEMPT = ['/', '/stock', '/permissions', '/store-permissions', '/reports', '/audit'];

export function canOpen(path: string, can: (p: string) => boolean) {
  const clean = path.replace(/\/+$/, '') || '/';
  return EXEMPT.includes(clean) || can(`screen.${clean.slice(1).replace(/\//g, '-')}`);
}
