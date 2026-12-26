// حساب الإقامة (من غير داتابيز): كل 24 ساعة من وقت الدخول = يوم، وأي جزء من اليوم بيتحسب يوم
import { billableDays } from '../common/rules';

export interface DayLine { name: string; qty: number; unitCents: number; category?: string; fee?: boolean }
// فترة = من وقت معيّن المريض على سرير ليه بنود يومية معيّنة
export interface Segment { from: string; label: string; bedId?: string; lines: DayLine[] }
export interface ChargeLine { description: string; quantity: number; unitCents: number; category?: string; serviceId?: string | null; key?: string; feeOf?: string }

const DAY_MS = 86_400_000;

// ops: أيام كل عملية المجانية بتبدأ من يوم العملية (addedAt). لو مفيش تاريخ، من أول الدخول
export function stayCharges(segments: Segment[], to: Date, ops: { stayDays: number; addedAt?: string }[] = []) {
  const start = new Date(segments[0].from);
  const days = billableDays(start, to);
  const free = new Set<number>();
  const dayOf = (at?: string) => (at ? Math.max(0, Math.floor((new Date(at).getTime() - start.getTime()) / DAY_MS)) : 0);
  for (const op of [...ops].sort((a, b) => dayOf(a.addedAt) - dayOf(b.addedAt))) {
    // لو العمليتين متداخلين، أيام التانية بتترحل لأول يوم لسه متحسبش مجاني
    for (let d = dayOf(op.addedAt), n = op.stayDays; n > 0; d++) {
      if (!free.has(d)) { free.add(d); n--; }
    }
  }
  const map = new Map<string, ChargeLine>();
  for (let i = 0; i < days; i++) {
    if (free.has(i)) continue;
    const dayStart = start.getTime() + i * DAY_MS;
    // اليوم بيتحسب على السرير اللي المريض كان عليه أول ما اليوم بدأ (فالتحويل ميحسبش اليوم مرتين)
    const seg = segments.filter((s) => new Date(s.from).getTime() <= dayStart).at(-1) ?? segments[0];
    for (const l of seg.lines) {
      const description = `${l.name} (${seg.label})`;
      const key = `${description}|${l.unitCents}`;
      const category = l.category ?? 'إقامة';
      const line: ChargeLine = map.get(key) ?? { description, quantity: 0, unitCents: l.unitCents, category, ...(l.fee ? { feeOf: `stay:${category}` } : { key: `stay:${category}` }) };
      line.quantity += l.qty;
      map.set(key, line);
    }
  }
  const lines = [...map.values()];
  return { days, lines, totalCents: lines.reduce((s, l) => s + l.quantity * l.unitCents, 0) };
}

// خدمات العملية متتحسبش تاني، واللي يزيد عن العدد ينزل بسعره
// السطور التابعة (خدمة طبية وخصم باكدج) بتقل بنفس نسبة البند الأصلي
export function coverIncluded<T extends { id?: string | null; parentId?: string | null; serviceId?: string | null; quantity: number; unitCents?: number; unitPrice?: string | number }>(
  lines: T[],
  operations: { services?: { serviceId: string; qty: number }[] }[],
): T[] {
  const left = new Map<string, number>();
  for (const s of operations.flatMap((o) => o.services ?? [])) left.set(s.serviceId, (left.get(s.serviceId) ?? 0) + s.qty);
  const kept = new Map<string, { qty: number; of: number }>();
  const mains = new Map<T, number>();
  for (const l of lines.filter((x) => !x.parentId)) {
    const free = Math.min(l.quantity, left.get(l.serviceId ?? '') ?? 0);
    if (free) left.set(l.serviceId!, left.get(l.serviceId!)! - free);
    mains.set(l, l.quantity - free);
    if (l.id) kept.set(l.id, { qty: l.quantity - free, of: l.quantity });
  }
  return lines.flatMap((l) => {
    if (!l.parentId) {
      const quantity = mains.get(l)!;
      return quantity > 0 ? [{ ...l, quantity }] : [];
    }
    const p = kept.get(l.parentId);
    if (!p || p.qty === p.of) return [l];
    if (p.qty === 0) return [];
    const price = l.unitCents ?? Math.round(Number(l.unitPrice) * 100);
    if (price < 0) return [{ ...l, quantity: Math.min(l.quantity, p.qty) }];
    // الخدمة الطبية على اللي المريض بيدفعه فعلاً، بعد خصم العملية والباكدج
    const packed = lines.filter((x) => x.parentId === l.parentId && Number(x.unitCents ?? x.unitPrice) < 0).reduce((s, x) => s + x.quantity, 0);
    const paying = p.qty - Math.min(packed, p.qty);
    if (paying === 0) return [];
    const cents = Math.round((price * paying) / (p.of - packed));
    return [{ ...l, ...(l.unitCents !== undefined ? { unitCents: cents } : { unitPrice: cents / 100 }) }];
  });
}
