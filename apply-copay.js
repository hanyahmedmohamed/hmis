// تحمّل الكشف من عقد الشركة + جدول تحمّل لكل خدمة. شغّله من فولدر المشروع بعد apply-visit-classes.js: node apply-copay.js
const fs = require('fs');

const files = {};
const style = {};
function load(f) {
  if (files[f] !== undefined) return;
  let s = fs.readFileSync(f, 'utf8');
  style[f] = { bom: s.charCodeAt(0) === 0xfeff, crlf: s.includes('\r\n') };
  if (style[f].bom) s = s.slice(1);
  files[f] = s.replace(/\r\n/g, '\n');
}
function rep(f, find, to) {
  load(f);
  const n = files[f].split(find).length - 1;
  if (n !== 1) throw new Error(`مش لاقي المكان المطلوب في ${f} (لقيته ${n} مرة): ${find.slice(0, 80)}`);
  files[f] = files[f].replace(find, () => to);
}

// ===== 1) التصنيفات بتتضاف بالإيد =====
const MIG = 'api/src/migrations/1803168000000-AddVisitClasses.ts';
load(MIG);
const a = files[MIG].indexOf('    for (const name of [');
const b = files[MIG].indexOf('  async down(');
if (a < 0 || b < a) throw new Error('مش لاقي إضافة التصنيفات في الـ migration (غالباً التعديل اتطبق)');
files[MIG] = files[MIG].slice(0, a) + '  }\n' + files[MIG].slice(b);

// ===== 2) حصة المريض من عقد الشركة =====
const VP = 'api/src/appointments/visit-price.ts';
rep(VP, "import { syncExtras } from '../inventory/sync-extras';", "import { syncExtras } from '../inventory/sync-extras';\nimport { companyShares } from '../billing/shares';");
rep(VP, `  return {
    visitClass: c.name as string,`, `  const total = Math.round((unitPrice + (medical?.amount ?? 0)) * 100) / 100;
  // نفس حساب الفاتورة: الكاش بيدفع الكل، والآجل حسب تحمّل العقد
  const [s] = await db.query('SELECT "category" FROM "price_list" WHERE "id" = $1', [c.serviceId]);
  const lines = [{ key: 'v', quantity: 1, unitCents: Math.round(unitPrice * 100), category: s.category, serviceId: c.serviceId }];
  const fees = medical ? [{ feeOf: 'v', quantity: 1, unitCents: Math.round(medical.amount * 100), category: s.category }] : [];
  const share = await companyShares(db.manager, companyId, '00000000-0000-0000-0000-000000000000', [...lines, ...fees]);
  const patientFee = share ? (Math.round(total * 100) - share.total) / 100 : total;
  return {
    visitClass: c.name as string,`);
rep(VP, "    fee: Math.round((unitPrice + (medical?.amount ?? 0)) * 100) / 100,\n", "    fee: total,\n    patientFee,\n");

const BK = 'api/src/appointments/booking.controller.ts';
rep(BK, "  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) patientPct: number;\n", "");
rep(BK, "({ ...d, ...q, patientFee: Math.round(q.fee * d.patientPct) / 100 })", "({ ...d, ...q })");
rep(BK, "IsUUID, Matches, Max, MaxLength, Min }", "IsUUID, Matches, MaxLength }");

const BF = 'web/src/pages/BookingForm.tsx';
rep(BF, "fee: '0', patientPct: '100', notes: '',", "fee: '0', notes: '',");
rep(BF, "const [fee, setFee] = useState<number | null>(null);", "const [price, setPrice] = useState<{ fee: number; patientFee: number } | null>(null);");
rep(BF, "    setFee(null);\n", "    setPrice(null);\n");
rep(BF, "setFee(r.data.fee); setMsg('');", "setPrice(r.data); setMsg('');");
rep(BF, "\n  const patientFee = ((fee ?? 0) * Number(v.patientPct)) / 100;", "");
rep(BF, "body: Record<string, unknown> = { ...v, patientPct: Number(v.patientPct) };", "body: Record<string, unknown> = { ...v };");
rep(BF, "value={fee === null ? '' : fee.toFixed(2)}", "value={price ? price.fee.toFixed(2) : ''}");
rep(BF, "        {input('patientPct', 'حصة المريض (%)', { type: 'number', min: 0, max: 100, step: '0.01', required: true })}\n", "");
rep(BF, "value={patientFee.toFixed(2)}", "value={price ? price.patientFee.toFixed(2) : ''}");
rep(BF, "saving || fee === null", "saving || price === null");

// ===== 3) جدول تحمّل لكل خدمة في الشركة =====
const CC = 'web/src/pages/CompanyCopay.tsx';
rep(CC, "  const isCredit = opt.companies", `  const [filter, setFilter] = useState('');
  const [drafts, setDrafts] = useState<Record<string, { type: string; value: string }>>({});
  useEffect(() => { setDrafts({}); setFilter(''); }, [companyId]);

  const shown = opt.services.filter((s) => \`\${s.category} \${s.name}\`.includes(filter.trim()));
  const draft = (id: string) => {
    const r = rules.find((x) => x.serviceId === id);
    return drafts[id] ?? { type: r?.type ?? '', value: r?.value != null ? String(Number(r.value)) : '' };
  };
  async function saveService(id: string) {
    const d = draft(id);
    const old = rules.find((x) => x.serviceId === id);
    setError('');
    try {
      if (!d.type) {
        if (old) await api.delete(\`/copay-rules/\${old.id}\`);
      } else {
        if (d.value === '') { setError('اكتب قيمة التحمّل'); return; }
        await api.put('/copay-rules', { companyId, serviceId: id, type: d.type, value: Number(d.value) });
      }
      await load();
      setDrafts(({ [id]: _, ...rest }) => rest);
    } catch (err) {
      setError(errorText(err));
    }
  }

  const isCredit = opt.companies`);
rep(CC, "          </table>\n        </>", `          </table>
          <h4>تحمّل كل خدمة</h4>
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="ابحث باسم الخدمة أو القسم" style={{ width: 260 }} />
          {shown.length > 100 && <p>ظاهر أول 100 من {shown.length} خدمة، استخدم البحث.</p>}
          <table style={{ width: '100%', marginTop: 8, textAlign: 'right' }}>
            <thead><tr><th>القسم</th><th>الخدمة</th><th>نوع التحمّل</th><th>القيمة</th><th /></tr></thead>
            <tbody>
              {shown.slice(0, 100).map((s) => {
                const d = draft(s.id);
                return (
                  <tr key={s.id}>
                    <td>{s.category}</td>
                    <td>{s.name}</td>
                    <td>
                      <select value={d.type} onChange={(e) => setDrafts({ ...drafts, [s.id]: { ...d, type: e.target.value } })}>
                        <option value="">حسب القسم أو العقد</option><option value="pct">نسبة %</option><option value="amount">مبلغ</option>
                      </select>
                    </td>
                    <td><input type="number" min={0} step="0.01" value={d.value} disabled={!d.type} style={{ width: 90 }} onChange={(e) => setDrafts({ ...drafts, [s.id]: { ...d, value: e.target.value } })} /></td>
                    <td><button type="button" disabled={!drafts[s.id]} onClick={() => saveService(s.id)}>حفظ</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>`);

for (const [f, content] of Object.entries(files)) {
  const s = style[f];
  fs.writeFileSync(f, (s.bom ? '\ufeff' : '') + (s.crlf ? content.replace(/\n/g, '\r\n') : content), 'utf8');
  console.log('✔', f);
}
console.log('تم. أعد تشغيل الـ API.');
