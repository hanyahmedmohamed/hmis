import { DataSource } from 'typeorm';

export interface EffectivePrice {
  serviceId: string;
  price: number;
  source: 'own' | 'derived';
  fromListId: string;
}

interface ListRow { id: string; baseListId: string | null; basePct: string }
interface PriceRow { listId: string; serviceId: string; price: string }
interface RuleRow { listId: string; category: string; basePct: string }

const markup = (price: number, pct: number) => Math.round((Math.round(price * 100) * (10000 + Math.round(pct * 100))) / 10000) / 100;

// السعر الفعلي لكل خدمة في القايمة: سعرها هي، أو محسوب من القايمة المصدر بنسبة القسم (أو النسبة العامة)
export async function effectivePrices(db: DataSource, listId: string): Promise<Map<string, EffectivePrice>> {
  const lists: ListRow[] = await db.query('SELECT "id", "baseListId", "basePct" FROM "price_lists"');
  const byId = new Map(lists.map((l) => [l.id, l]));

  const chain: string[] = [];
  const seen = new Set<string>();
  let cur: string | null = listId;
  while (cur && !seen.has(cur) && byId.has(cur)) {
    seen.add(cur);
    chain.push(cur);
    cur = byId.get(cur)!.baseListId;
  }
  if (!chain.length) return new Map();

  const rows: PriceRow[] = await db.query('SELECT "listId", "serviceId", "price" FROM "list_prices" WHERE "listId" = ANY($1::uuid[])', [chain]);
  const own = new Map<string, PriceRow[]>();
  for (const r of rows) own.set(r.listId, [...(own.get(r.listId) ?? []), r]);

  const cats: { id: string; category: string }[] = await db.query('SELECT "id", "category" FROM "price_list"');
  const catOf = new Map(cats.map((c) => [c.id, c.category]));
  const rules: RuleRow[] = await db.query('SELECT "listId", "category", "basePct" FROM "list_category_rules" WHERE "listId" = ANY($1::uuid[]) AND "basePct" IS NOT NULL', [chain]);
  const catPct = new Map(rules.map((r) => [r.listId + '|' + r.category, Number(r.basePct)]));

  let prev = new Map<string, EffectivePrice>();
  for (let i = chain.length - 1; i >= 0; i--) {
    const next = new Map<string, EffectivePrice>();
    if (i < chain.length - 1) {
      const general = Number(byId.get(chain[i])!.basePct);
      for (const [sid, e] of prev) {
        const pct = catPct.get(chain[i] + '|' + catOf.get(sid)) ?? general;
        next.set(sid, { serviceId: sid, price: markup(e.price, pct), source: 'derived', fromListId: e.fromListId });
      }
    }
    for (const r of own.get(chain[i]) ?? []) next.set(r.serviceId, { serviceId: r.serviceId, price: Number(r.price), source: 'own', fromListId: chain[i] });
    prev = next;
  }
  return prev;
}
