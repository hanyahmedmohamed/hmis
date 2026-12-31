// يعرض سعر البيع للمستلزم في الرصيد الافتتاحي (بعد apply-opening-balance.cjs). شغّله من فولدر المشروع:  node apply-opening-price.cjs
const fs = require('fs');
const PAGE = 'web/src/pages/OpeningBalance.tsx';
const raw = fs.readFileSync(PAGE, 'utf8');
const eol = raw.includes('\r\n') ? '\r\n' : '\n';
let text = raw.replace(/\r\n/g, '\n');
function edit(find, replace) {
  if (text.split(find).length !== 2) throw new Error(`مش لاقي المكان المطلوب:\n${find}`);
  text = text.replace(find, () => replace);
}

edit(`const blank = (): Row`, `interface Tier { fromCost: string; toCost: string | null; pct: string; kind: 'markup' | 'percent' }
const blank = (): Row`);
edit(`  const [busy, setBusy] = useState(false);
`, `  const [busy, setBusy] = useState(false);
  const [tiers, setTiers] = useState<Tier[]>([]);
`);
edit(`setStores(r.data.stores); })`, `setStores(r.data.stores); setTiers(r.data.tiers); })`);
edit(`  async function save(`, `  // سعر المستلزم من الشريحة، للعرض بس (السيرفر بيحسبه وقت الحفظ)
  const tierPrice = (unitCost: string) => {
    if (!unitCost) return '';
    const cost = Number(unitCost);
    const t = [...tiers].reverse().find((x) => cost >= Number(x.fromCost) && (x.toCost === null || cost < Number(x.toCost)));
    if (!t) return 'مفيش شريحة';
    return (t.kind === 'markup' ? cost * (1 + Number(t.pct) / 100) : (cost * Number(t.pct)) / 100).toFixed(2);
  };

  async function save(`);
edit(`: <span>{item ? 'السعر من الشرائح' : ''}</span>}`, `: item && <label>سعر البيع <input readOnly value={tierPrice(r.unitCost)} placeholder="من الشرائح" /></label>}`);

fs.copyFileSync(PAGE, PAGE + '.bak-price');
fs.writeFileSync(PAGE, text.replace(/\n/g, eol));
console.log('OK', PAGE);
