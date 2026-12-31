// رقم لكل زيارة + قفل وفتح الفاتورة. شغّله من فولدر المشروع:  node apply-bill-lock.cjs
const fs = require('fs');
const files = {};
const eol = {};
const created = {};
function edit(path, find, replace) {
  if (!(path in files)) {
    const raw = fs.readFileSync(path, 'utf8');
    eol[path] = raw.includes('\r\n') ? '\r\n' : '\n';
    files[path] = raw.replace(/\r\n/g, '\n');
  }
  if (files[path].split(find).length !== 2) throw new Error(`مش لاقي المكان المطلوب في ${path}:\n${find}`);
  files[path] = files[path].replace(find, () => replace);
}
const CTRL = 'api/src/inventory/charges.controller.ts';
const PAGE = 'web/src/pages/Charges.tsx';
const WARDS = 'api/src/wards/wards.service.ts';
const PRINT = 'web/src/printStatement.ts';

// ---------- قاعدة البيانات: الرقم والقفل ----------
created['api/src/migrations/1805200000000-VisitBillLock.ts'] = `import { MigrationInterface, QueryRunner } from 'typeorm';

export class VisitBillLock1805200000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE SEQUENCE "encounter_seq"');
    for (const t of ['visits', 'admissions']) {
      await q.query(\`ALTER TABLE "\${t}" ADD COLUMN "encounterNo" bigint, ADD COLUMN "billClosedAt" timestamptz, ADD COLUMN "billClosedBy" varchar\`);
    }
    // القديم بياخد أرقام بترتيب تاريخه، داخلي وخارجي مع بعض
    await q.query(\`CREATE TEMP TABLE "enc_tmp" AS SELECT "id", row_number() OVER (ORDER BY "at", "id") AS "n"
      FROM (SELECT "id", "createdAt" AS "at" FROM "visits" UNION ALL SELECT "id", "admittedAt" FROM "admissions") x\`);
    for (const t of ['visits', 'admissions']) {
      await q.query(\`UPDATE "\${t}" v SET "encounterNo" = e."n" FROM "enc_tmp" e WHERE e."id" = v."id"\`);
      await q.query(\`ALTER TABLE "\${t}" ALTER COLUMN "encounterNo" SET DEFAULT nextval('encounter_seq'), ALTER COLUMN "encounterNo" SET NOT NULL\`);
      await q.query(\`CREATE UNIQUE INDEX "uq_\${t}_encounter_no" ON "\${t}" ("encounterNo")\`);
    }
    await q.query(\`SELECT setval('encounter_seq', COALESCE((SELECT max("n") FROM "enc_tmp"), 0) + 1, false)\`);
    await q.query('DROP TABLE "enc_tmp"');
    await q.query(\`CREATE TABLE "bill_events" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "refId" uuid NOT NULL, "action" varchar NOT NULL,
      "reason" varchar, "byUser" varchar NOT NULL, "at" timestamptz NOT NULL DEFAULT now())\`);

    // القفل في قاعدة البيانات، فأي شاشة بتحاول تعدّل في فاتورة مقفولة بتترفض
    await q.query(\`CREATE FUNCTION assert_bill_open(ref uuid) RETURNS void AS $$
      BEGIN
        IF EXISTS (SELECT 1 FROM "visits" WHERE "id" = ref AND "billClosedAt" IS NOT NULL)
           OR EXISTS (SELECT 1 FROM "admissions" WHERE "id" = ref AND "billClosedAt" IS NOT NULL) THEN
          RAISE EXCEPTION 'BILL_CLOSED';
        END IF;
      END $$ LANGUAGE plpgsql\`);
    // التحصيل وإصدار الفاتورة مسموحين بعد القفل، عشان كده بنقارن أعمدة المحتوى بس
    await q.query(\`CREATE FUNCTION guard_bill() RETURNS trigger AS $$
      DECLARE o jsonb; n jsonb; r jsonb; ref uuid; k text; changed boolean := TG_OP <> 'UPDATE';
      BEGIN
        IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
        IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
        r := COALESCE(n, o);
        IF TG_OP = 'UPDATE' THEN
          FOREACH k IN ARRAY TG_ARGV LOOP
            IF (o -> k) IS DISTINCT FROM (n -> k) AND NOT (TG_TABLE_NAME = 'patient_charges' AND k = 'status' AND n ->> 'status' = 'paid') THEN changed := true; END IF;
          END LOOP;
        END IF;
        IF changed THEN
          IF TG_TABLE_NAME = 'patient_order_lines' THEN
            SELECT COALESCE("visitId", "admissionId") INTO ref FROM "patient_orders" WHERE "id" = (r ->> 'orderId')::uuid;
          ELSE
            ref := COALESCE(r ->> 'visitId', r ->> 'admissionId')::uuid;
          END IF;
          PERFORM assert_bill_open(ref);
        END IF;
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql\`);
    const guarded: [string, string][] = [
      ['patient_charges', "'qty','unitPrice','description','discountPct','copayType','copayValue','companyId','serviceId','status'"],
      ['patient_order_lines', "'itemId','qty','dispensedQty','returnedQty','unitPrice'"],
      ['custody_settlements', "'qty','unitPrice','status'"],
      ['prescriptions', "'status'"],
    ];
    for (const [t, cols] of guarded) {
      await q.query(\`CREATE TRIGGER "trg_bill_lock" BEFORE INSERT OR UPDATE OR DELETE ON "\${t}" FOR EACH ROW EXECUTE FUNCTION guard_bill(\${cols})\`);
    }
    await q.query(\`CREATE FUNCTION guard_admission_ops() RETURNS trigger AS $$
      BEGIN
        IF OLD."billClosedAt" IS NOT NULL AND NEW."billClosedAt" IS NOT NULL AND to_jsonb(OLD) -> 'operation' IS DISTINCT FROM to_jsonb(NEW) -> 'operation' THEN
          RAISE EXCEPTION 'BILL_CLOSED';
        END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql\`);
    await q.query('CREATE TRIGGER "trg_bill_lock_ops" BEFORE UPDATE ON "admissions" FOR EACH ROW EXECUTE FUNCTION guard_admission_ops()');
  }

  async down(q: QueryRunner): Promise<void> {
    for (const t of ['patient_charges', 'patient_order_lines', 'custody_settlements', 'prescriptions']) await q.query(\`DROP TRIGGER "trg_bill_lock" ON "\${t}"\`);
    await q.query('DROP TRIGGER "trg_bill_lock_ops" ON "admissions"');
    await q.query('DROP FUNCTION guard_bill, guard_admission_ops, assert_bill_open');
    await q.query('DROP TABLE "bill_events"');
    for (const t of ['visits', 'admissions']) await q.query(\`ALTER TABLE "\${t}" DROP COLUMN "encounterNo", DROP COLUMN "billClosedAt", DROP COLUMN "billClosedBy"\`);
    await q.query('DROP SEQUENCE "encounter_seq"');
  }
}
`;

// رسالة مفهومة بدل خطأ 500
created['api/src/common/bill-closed.filter.ts'] = `import { ArgumentsHost, BadRequestException, Catch } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { QueryFailedError } from 'typeorm';

@Catch(QueryFailedError)
export class BillClosedFilter extends BaseExceptionFilter {
  catch(e: QueryFailedError, host: ArgumentsHost) {
    super.catch(e.message.includes('BILL_CLOSED') ? new BadRequestException('الفاتورة مقفولة، لازم حد معاه صلاحية يفتحها الأول') : e, host);
  }
}
`;
edit('api/src/main.ts', `import { NestFactory } from '@nestjs/core';`, `import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { BillClosedFilter } from './common/bill-closed.filter';`);
edit('api/src/main.ts', `  app.enableCors(`, `  app.useGlobalFilters(new BillClosedFilter(app.get(HttpAdapterHost).httpAdapter));
  app.enableCors(`);

// ---------- الصلاحية ----------
edit('api/src/users/permission.enum.ts', `  PricesManage = 'prices.manage',`, `  PricesManage = 'prices.manage',
  BillReopen = 'billing.reopen',`);
edit('web/src/pages/permissionLabels.ts', `export const labels: Record<string, string> = {\n`, `export const labels: Record<string, string> = {\n  'billing.reopen': 'فتح الفاتورة المقفولة',\n`);

// ---------- السيرفر ----------
edit(CTRL, `import { Roles } from '../auth/roles.decorator';`, `import { Roles } from '../auth/roles.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { Permission } from '../users/permission.enum';`);
edit(CTRL, `      \`SELECT v."id", p."fullName", p."mrn", v."createdAt" AS "at", v."complaint",`, `      \`SELECT v."encounterNo", v."billClosedAt", v."id", p."fullName", p."mrn", v."createdAt" AS "at", v."complaint",`);
edit(CTRL, `        \`SELECT a."id", p."fullName", p."mrn", a."admittedAt" AS "at",`, `        \`SELECT a."encounterNo", a."billClosedAt", a."id", p."fullName", p."mrn", a."admittedAt" AS "at",`);
// المقفولة تفضل ظاهرة عشان تتفتح
edit(CTRL, `WHERE v."createdAt" > now() - interval '7 days' ORDER BY`, `WHERE v."createdAt" > now() - interval '7 days' OR v."billClosedAt" > now() - interval '90 days' ORDER BY`);
edit(CTRL, `d."fullName" AS "doctorName", u."fullName" AS "accountant"`, `d."fullName" AS "doctorName", u."fullName" AS "accountant", v."encounterNo", v."billClosedAt"`);
edit(CTRL, `  @Post()
  @Roles(...STAFF)
  add(`, `  @Post('bill/:id/close')
  @Roles(Role.Admin, Role.Receptionist)
  closeBill(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {
    return this.db.transaction(async (m) => {
      const t = await this.billTable(m, id);
      const rows = await m.query(\`WITH u AS (UPDATE "\${t}" SET "billClosedAt" = now(), "billClosedBy" = $2 WHERE "id" = $1 AND "billClosedAt" IS NULL RETURNING "id") SELECT "id" FROM u\`, [id, req.user.email]);
      if (!rows.length) throw new BadRequestException('الفاتورة مقفولة بالفعل');
      await m.query(\`INSERT INTO "bill_events" ("refId", "action", "byUser") VALUES ($1, 'close', $2)\`, [id, req.user.email]);
      return { ok: true };
    });
  }

  @Post('bill/:id/open')
  @UseGuards(PermissionsGuard)
  @RequirePermissions(Permission.BillReopen)
  openBill(@Param('id', ParseUUIDPipe) id: string, @Body() d: { reason?: string }, @Req() req: U) {
    const reason = String(d?.reason ?? '').trim().slice(0, 300);
    if (!reason) throw new BadRequestException('اكتب سبب الفتح');
    return this.db.transaction(async (m) => {
      const t = await this.billTable(m, id);
      const [e] = await m.query(\`SELECT * FROM "\${t}" WHERE "id" = $1 FOR UPDATE\`, [id]);
      if (!e.billClosedAt) throw new BadRequestException('الفاتورة مفتوحة أصلاً');
      if (t === 'admissions' && e.dischargedAt) throw new BadRequestException('المريض خرج وفاتورة الخروج صدرت، مينفعش تتفتح');
      await m.query(\`UPDATE "\${t}" SET "billClosedAt" = NULL, "billClosedBy" = NULL WHERE "id" = $1\`, [id]);
      // فاتورة الخارجي اللي صدرت ولسه متحصلش منها حاجة بتتلغي، وبنودها ترجع للتعديل
      if (t === 'visits') {
        const invoices: { id: string; number: string; paid: string }[] = await m.query(
          \`SELECT "id", "number", "paid" FROM "invoices" WHERE "status" <> 'void' AND "id" IN (
             SELECT "invoiceId" FROM "patient_charges" WHERE "visitId" = $1
             UNION SELECT "invoiceId" FROM "custody_settlements" WHERE "visitId" = $1
             UNION SELECT "invoiceId" FROM "prescriptions" WHERE "visitId" = $1) FOR UPDATE\`, [id]);
        const paid = invoices.find((i) => Number(i.paid) > 0);
        if (paid) throw new BadRequestException(\`الفاتورة \${paid.number} اتحصل منها فلوس، محتاجة مرتجع الأول\`);
        if (invoices.length) {
          const ids = invoices.map((i) => i.id);
          await m.query(\`UPDATE "invoices" SET "status" = 'void' WHERE "id" = ANY($1::uuid[])\`, [ids]);
          for (const table of ['patient_charges', 'custody_settlements', 'prescriptions']) {
            await m.query(\`UPDATE "\${table}" SET "invoiceId" = NULL WHERE "invoiceId" = ANY($1::uuid[])\`, [ids]);
          }
          await m.query('UPDATE "patient_order_lines" SET "invoicedQty" = 0 WHERE "orderId" IN (SELECT "id" FROM "patient_orders" WHERE "visitId" = $1)', [id]);
        }
      }
      await m.query(\`INSERT INTO "bill_events" ("refId", "action", "reason", "byUser") VALUES ($1, 'open', $2, $3)\`, [id, reason, req.user.email]);
      return { ok: true };
    });
  }

  // تعديل كمية خدمة في فاتورة مفتوحة
  @Patch(':id/qty')
  @Roles(...STAFF)
  setQty(@Param('id', ParseUUIDPipe) id: string, @Body() d: { qty?: number }) {
    const qty = Number(d?.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000) throw new BadRequestException('الكمية مش صح');
    return this.db.transaction(async (m) => {
      const [c] = await m.query('SELECT * FROM "patient_charges" WHERE "id" = $1 FOR UPDATE', [id]);
      if (!c) throw new NotFoundException('البند مش موجود');
      if (c.parentId || c.status !== 'unpaid' || c.invoiceId) throw new BadRequestException('البند ده مينفعش يتعدل');
      if (c.labOrderId || c.radOrderId) throw new BadRequestException('التحاليل والأشعة بتتضاف أو تتلغي، مش بتتعدل كميتها');
      await m.query('UPDATE "patient_charges" SET "qty" = $2 WHERE "id" = $1', [id, qty]);
      await syncExtras(m, c.visitId ?? c.admissionId);
      return { ok: true };
    });
  }

  private async billTable(m: EntityManager, id: string): Promise<'visits' | 'admissions'> {
    const [v] = await m.query('SELECT 1 AS "x" FROM "visits" WHERE "id" = $1', [id]);
    if (v) return 'visits';
    const [a] = await m.query('SELECT 1 AS "x" FROM "admissions" WHERE "id" = $1', [id]);
    if (a) return 'admissions';
    throw new NotFoundException('الزيارة مش موجودة');
  }

  @Post()
  @Roles(...STAFF)
  add(`);
edit(WARDS, `co."name" AS "companyName", COALESCE(co."isCash", true) AS "isCash", pl."name" AS "listName", u."fullName" AS "accountant"`,
  `co."name" AS "companyName", COALESCE(co."isCash", true) AS "isCash", pl."name" AS "listName", u."fullName" AS "accountant", a."encounterNo", a."billClosedAt"`);

// ---------- الطباعة ----------
edit(PRINT, `lines: Line[]; numbers: string[]; invoicePaid: number;`, `lines: Line[]; numbers: string[]; invoicePaid: number; encounterNo: string; billClosedAt: string | null;`);
edit(PRINT, `  const info: [string, string, string, string][] = [\n`, `  const info: [string, string, string, string][] = [
    ['Visit Number:', \`\${s.inpatient ? 'IP' : 'OP'}-\${s.encounterNo}\`, 'Invoice Status:', s.billClosedAt ? 'Closed' : 'Open'],\n`);

// ---------- الشاشة ----------
edit(PAGE, `interface Enc { id: string;`, `interface Enc { encounterNo: string; billClosedAt: string | null; id: string;`);
edit(PAGE, `  const { user, hasRole } = useAuth();`, `  const { user, hasRole, can } = useAuth();`);
edit(PAGE, `  const [gone, setGone]`, `  const closed = !!enc?.billClosedAt;
  async function bill(action: 'close' | 'open') {
    const reason = action === 'open' ? window.prompt('سبب فتح الفاتورة:')?.trim() : undefined;
    if (action === 'open' && !reason) return;
    if (action === 'close' && !window.confirm('قفل الفاتورة؟ مش هينفع حد يعدل فيها غير لما تتفتح.')) return;
    try {
      await api.post(\`/charges/bill/\${refId}/\${action}\`, { reason });
      setMsg(action === 'close' ? 'اتقفلت الفاتورة' : 'اتفتحت الفاتورة');
      await loadEncs(); loadCharges();
    } catch (e) { setMsg(errMsg(e)); }
  }
  async function editQty(c: Charge) {
    const value = window.prompt('الكمية الجديدة:', String(c.qty));
    if (!value) return;
    try { await api.patch(\`/charges/\${c.id}/qty\`, { qty: Number(value) }); setMsg('تم التعديل'); loadCharges(); } catch (e) { setMsg(errMsg(e)); }
  }

  const [gone, setGone]`);
edit(PAGE, `<option key={e.id} value={e.id}>{e.fullName}`, `<option key={e.id} value={e.id}>#{e.encounterNo} {e.billClosedAt ? '🔒 ' : ''}{e.fullName}`);
edit(PAGE, `          <p>
            الشركة:`, `          <p>
            رقم الزيارة: <b>{kind === 'inpatient' ? 'IP' : 'OP'}-{enc.encounterNo}</b> — الفاتورة: <b style={{ color: closed ? '#dc2626' : '#16a34a' }}>{closed ? 'مقفولة' : 'مفتوحة'}</b>{' '}
            {!closed && canPay && <button onClick={() => bill('close')}>قفل الفاتورة</button>}
            {closed && can('billing.reopen') && <button onClick={() => bill('open')}>فتح الفاتورة</button>}
          </p>
          <p>
            الشركة:`);
edit(PAGE, `{enc.companyId && <h3>إضافة خدمة</h3>}
          {enc.companyId && <div`, `{enc.companyId && !closed && <h3>إضافة خدمة</h3>}
          {enc.companyId && !closed && <div`);
edit(PAGE, `{enc.companyId && found.length > 0 && (`, `{enc.companyId && !closed && found.length > 0 && (`);
edit(PAGE, `<td>{c.status === 'unpaid' && !c.invoiceId && <button onClick={() => cancel(c.id)}>إلغاء</button>}</td>`,
  `<td>{!closed && c.status === 'unpaid' && !c.invoiceId && <><button onClick={() => editQty(c)}>تعديل</button> <button onClick={() => cancel(c.id)}>إلغاء</button></>}</td>`);

// الكتابة بس بعد ما كل التعديلات تنجح
for (const [p, text] of Object.entries(files)) {
  fs.copyFileSync(p, p + '.bak-bill');
  fs.writeFileSync(p, text.replace(/\n/g, eol[p]));
  console.log('OK', p);
}
for (const [p, text] of Object.entries(created)) { fs.writeFileSync(p, text); console.log('NEW', p); }
console.log('تم. دلوقتي:  cd api ; npm run migration:run');
