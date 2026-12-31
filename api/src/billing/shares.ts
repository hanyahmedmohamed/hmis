import { EntityManager } from 'typeorm';
import { listCopay } from './list-copay';

// تقسيم الحساب بين المريض والشركة (الآجل): تحمّل المريض، والخدمة الطبية بنفس النسبة، وحد أقصى لمدفوع الشركة
export interface ShareLine {
  quantity: number; unitCents: number; category?: string; serviceId?: string | null;
  id?: string; parentId?: string | null; key?: string; feeOf?: string;
  copayType?: string | null; copayValue?: string | number | null;
  excluded?: boolean; // صنف مستثنى: المريض بيدفعه كله
}
export interface Rule { category: string | null; serviceId: string | null; type: string | null; value: string | number | null; maxCompany: string | number | null }
export interface Used { total: number; byCategory: Record<string, number> }
// تعديلات خاصة بالدخول من شاشة حساب الداخلي، بتغلب على العقد
export interface Override { categoryPct?: Record<string, number> | null; max?: { type: 'pct' | 'amount'; value: number } | null }

const cents = (v: string | number) => Math.round(Number(v) * 100);

export function splitShares(lines: ShareLine[], rules: Rule[], used: Used = { total: 0, byCategory: {} }, visitPct: number | null = null, override: Override = {}) {
  const company = lines.map(() => 0);
  const byCategory: Record<string, number> = {};
  const overall = rules.find((r) => !r.category && !r.serviceId);
  const catRule = (c: string) => rules.find((r) => r.category === c && !r.serviceId);
  // حد الدخول (نسبة من إجمالي الفاتورة أو مبلغ) بيحل محل حد العقد الكلي، وحدود الأقسام بتفضل
  const gross = lines.reduce((s, l) => s + l.quantity * l.unitCents, 0);
  const cap = override.max
    ? override.max.type === 'pct' ? Math.round((gross * override.max.value) / 100) : cents(override.max.value)
    : overall?.maxCompany != null ? cents(overall.maxCompany) : null;
  let totalLeft = cap != null ? Math.max(0, cap - used.total) : Infinity;
  const catLeft = new Map<string, number>();
  const left = (c: string) => {
    if (!catLeft.has(c)) {
      const max = catRule(c)?.maxCompany;
      catLeft.set(c, max != null ? Math.max(0, cents(max) - (used.byCategory[c] ?? 0)) : Infinity);
    }
    return catLeft.get(c)!;
  };

  // سطر الخصم بتاع الباكدج (سالب) بيتطرح من البند الأصلي
  const isDeduction = (l: ShareLine) => !!l.parentId && l.unitCents < 0;
  const isFee = (l: ShareLine) => !!l.feeOf && !isDeduction(l);
  const bases = lines.map((l, i) => ({ l, i })).filter(({ l }) => !isFee(l) && !isDeduction(l)).map(({ l, i }) => {
    const packed = lines.filter((x) => isDeduction(x) && x.parentId === l.id);
    const net = l.quantity * l.unitCents + packed.reduce((s, x) => s + x.quantity * x.unitCents, 0);
    return { l, i, net, netQty: l.quantity - packed.reduce((s, x) => s + x.quantity, 0), key: l.key ?? l.id ?? `#${i}` };
  });
  const groupNet = new Map<string, number>();
  for (const b of bases) groupNet.set(b.key, (groupNet.get(b.key) ?? 0) + b.net);

  for (const b of bases) {
    const category = b.l.category ?? '';
    const own = b.l.excluded ? { type: 'pct', value: 100 } : b.l.copayType ? { type: b.l.copayType, value: b.l.copayValue! } : null;
    const rule = own
      ?? (override.categoryPct?.[category] != null ? { type: 'pct', value: override.categoryPct[category] } : null)
      ?? (visitPct != null ? { type: 'pct', value: visitPct } : null)
      ?? rules.find((r) => r.serviceId && r.serviceId === b.l.serviceId && r.type)
      ?? (catRule(category)?.type ? catRule(category) : null)
      ?? (overall?.type ? overall : null);
    let patient = 0;
    if (rule) {
      patient = rule.type === 'pct' ? Math.round((b.net * Number(rule.value)) / 100) : cents(rule.value!) * b.netQty;
    }
    let base = b.net - Math.max(0, Math.min(patient, b.net));

    const fees = lines.map((l, i) => ({ l, i })).filter(({ l, i }) => isFee(l) && l.feeOf === b.key);
    const groupNetValue = groupNet.get(b.key)!;
    const feeShares = fees.map(({ l, i }) => ({
      i, want: groupNetValue > 0 ? Math.round((l.quantity * l.unitCents * base) / groupNetValue) : 0,
    }));
    const feeWant = feeShares.reduce((s, f) => s + f.want, 0);

    // الحد الأقصى بيشمل الخدمة الطبية، والزيادة على المريض
    const want = base + feeWant;
    const allowed = Math.min(want, left(category), totalLeft);
    let feeAllowed = feeWant;
    if (allowed < want) {
      const newBase = want ? Math.round((base * allowed) / want) : 0;
      feeAllowed = allowed - newBase;
      base = newBase;
    }
    company[b.i] = base;
    let rest = feeAllowed;
    feeShares.forEach((f, n) => {
      const x = n === feeShares.length - 1 ? rest : Math.round(feeWant ? (f.want * feeAllowed) / feeWant : 0);
      company[f.i] += x;
      rest -= x;
    });
    catLeft.set(category, left(category) - allowed);
    totalLeft -= allowed;
    byCategory[category] = (byCategory[category] ?? 0) + allowed;
  }
  return { company, total: company.reduce((s, x) => s + x, 0), byCategory };
}

// بيرجع null لو المريض نقدي: الحساب وقتها زي ما هو (تأمين المريض)
export async function companyShares(m: EntityManager, companyId: string | null, encounterId: string, lines: ShareLine[], copayPct?: number | null) {
  if (!companyId) return null;
  const [co] = await m.query('SELECT "name", "isCash", "listId" FROM "companies" WHERE "id" = $1', [companyId]);
  if (!co || co.isCash) return null;
  const own: Rule[] = await m.query('SELECT * FROM "copay_rules" WHERE "companyId" = $1', [companyId]);
  // الأولوية: خدمة في عقد الشركة، ثم الخدمة في قايمة الأسعار، ثم القسم، ثم العقد كله
  const fromList = (await listCopay(m, co.listId)).map((r) => ({ category: null, serviceId: r.serviceId, type: r.type, value: r.value, maxCompany: null }));
  const rules: Rule[] = [...own, ...fromList];
  const prior: { total: string; byCategory: Record<string, number> | null }[] = await m.query(
    `SELECT "insurerShare" AS "total", "companyByCategory" AS "byCategory" FROM "invoices" WHERE "encounterId" = $1 AND "status" <> 'void'`, [encounterId]);
  const used: Used = { total: 0, byCategory: {} };
  for (const p of prior) {
    used.total += cents(p.total);
    for (const [c, v] of Object.entries(p.byCategory ?? {})) used.byCategory[c] = (used.byCategory[c] ?? 0) + v;
  }
  // النسبة المتعدلة على الزيارة أو الدخول (وقت المعاينة قبل الحجز بتتبعت مع الطلب)
  let pct = copayPct;
  if (pct === undefined) {
    const [e] = await m.query('SELECT "copayPct" FROM "visits" WHERE "id" = $1 UNION ALL SELECT "copayPct" FROM "admissions" WHERE "id" = $1', [encounterId]);
    pct = e?.copayPct == null ? null : Number(e.copayPct);
  }
  // الأصناف المستثنية: أوردرات المخزن، والعهد، والروشتات
  const excluded: { id: string }[] = await m.query(
    `SELECT l."id"::text AS "id" FROM "patient_order_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE i."excluded" AND l."id"::text = ANY($1::text[])
     UNION SELECT s."id"::text FROM "custody_settlements" s JOIN "custody_lines" l ON l."id" = s."lineId" JOIN "inv_items" i ON i."id" = l."itemId" WHERE i."excluded" AND s."id"::text = ANY($1::text[])
     UNION SELECT it."id"::text FROM "prescription_items" it JOIN "inv_items" i ON i."drugId" = it."drugId" WHERE i."excluded" AND it."id"::text = ANY($1::text[])`,
    [lines.map((l) => l.id).filter(Boolean)]);
  const out = new Set(excluded.map((x) => x.id));
  const [adm] = await m.query('SELECT "categoryCopay", "maxCompanyType", "maxCompanyValue" FROM "admissions" WHERE "id" = $1', [encounterId]);
  const override: Override = {
    categoryPct: adm?.categoryCopay ?? null,
    max: adm?.maxCompanyType ? { type: adm.maxCompanyType, value: Number(adm.maxCompanyValue) } : null,
  };
  return { name: co.name as string, ...splitShares(lines.map((l) => ({ ...l, excluded: !!l.id && out.has(l.id) })), rules, used, pct, override) };
}
