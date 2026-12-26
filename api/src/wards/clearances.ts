// الإدارات اللي لازم تعتمد خروج المريض. الحسابات آخر واحدة
export const DEPARTMENTS = { nursing: 'التمريض', pharmacy: 'الصيدلية', lab: 'المعمل', radiology: 'الأشعة', accounts: 'الحسابات' } as const;
export type Department = keyof typeof DEPARTMENTS;

export function missingForDischarge(order: unknown, clearances: Record<string, unknown> | null): string | null {
  if (!order) return 'لازم الطبيب يكتب أمر الخروج الأول';
  const left = (Object.keys(DEPARTMENTS) as Department[]).filter((d) => !clearances?.[d]).map((d) => DEPARTMENTS[d]);
  return left.length ? `ناقص اعتماد: ${left.join('، ')}` : null;
}
