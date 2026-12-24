import { EntityManager } from 'typeorm';

// نصيب شركة التأمين المسجلة على المريض (نفس حساب الفاتورة اليدوية)
export async function insurerShare(m: EntityManager, patientId: string, totalCents: number) {
  const [i] = await m.query(
    'SELECT i."name", i."coverage" FROM "patients" p JOIN "insurers" i ON i."id" = p."insurerId" WHERE p."id" = $1', [patientId]);
  return { name: (i?.name ?? null) as string | null, cents: Math.round((totalCents * (i?.coverage ?? 0)) / 100) };
}
