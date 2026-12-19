export const both = (ar: string, en?: string | null) => (en ? `${ar} / ${en}` : ar);
export const searchText = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' ').toLowerCase();
