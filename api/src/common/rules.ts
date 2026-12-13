// قواعد صافية (من غير داتابيز) عشان نقدر نختبرها بسهولة

export const toCents = (v: string | number) => Math.round(Number(v) * 100);
export const fromCents = (c: number) => (c / 100).toFixed(2);

const DAY_MS = 86_400_000;

// أي جزء من اليوم يتحسب يوم كامل، وأقل حاجة يوم واحد
export function billableDays(from: Date, to: Date) {
  return Math.max(1, Math.ceil((to.getTime() - from.getTime()) / DAY_MS));
}

// فصائل المتبرع المسموحة لكل فصيلة مريض
export const COMPATIBLE: Record<string, string[]> = {
  'O-': ['O-'],
  'O+': ['O+', 'O-'],
  'A-': ['A-', 'O-'],
  'A+': ['A+', 'A-', 'O+', 'O-'],
  'B-': ['B-', 'O-'],
  'B+': ['B+', 'B-', 'O+', 'O-'],
  'AB-': ['AB-', 'A-', 'B-', 'O-'],
  'AB+': ['AB+', 'AB-', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-'],
};