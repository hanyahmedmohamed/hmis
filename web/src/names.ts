import { getLang } from './lang';

export const both = (ar: string, en?: string | null) => (getLang() === 'en' ? (en || ar) : ar);
export const searchText = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' ').toLowerCase();
