// تصنيفات الكشف. شغّله من فولدر المشروع: node apply-visit-classes.js
const fs = require('fs');

const files = {};   // المحتوى الجديد، مبيتكتبش حاجة غير لما كل التعديلات تنجح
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
const create = (f, content) => {
  if (fs.existsSync(f)) throw new Error(`الملف موجود قبل كده: ${f} (غالباً التعديل اتطبق)`);
  files[f] = content;
};

// ===================== 1) قاعدة البيانات =====================
create('api/src/migrations/1803168000000-AddVisitClasses.ts', `import { MigrationInterface, QueryRunner } from 'typeorm';

// كل تصنيف كشف = خدمة في دليل الخدمات، فسعره بيتظبط من قوايم الأسعار والشركات
export class AddVisitClasses1803168000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(\`CREATE TABLE "visit_classes" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "name" varchar NOT NULL,
      "serviceId" uuid NOT NULL UNIQUE REFERENCES "price_list"("id") ON DELETE CASCADE,
      "doctorId" uuid REFERENCES "doctors"("id") ON DELETE CASCADE,
      "isActive" boolean NOT NULL DEFAULT true)\`);
    await q.query(\`CREATE UNIQUE INDEX "visit_classes_name_uq" ON "visit_classes" ("name", COALESCE("doctorId"::text, ''))\`);
    for (const name of ['عيادات', 'خاص', 'طوارئ']) {
      await q.query(\`INSERT INTO "price_list" ("code", "name", "category", "price")
        VALUES ('VK-' || upper(substr(gen_random_uuid()::text, 1, 8)), $1, 'عيادات', 0) ON CONFLICT ("name") DO NOTHING\`, ['كشف ' + name]);
      await q.query('INSERT INTO "visit_classes" ("name", "serviceId") SELECT $1::varchar, "id" FROM "price_list" WHERE "name" = $2', [name, 'كشف ' + name]);
    }
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "visit_classes"');
  }
}
`);

// ===================== 2) التسعير وتحميل الكشف =====================
create('api/src/appointments/visit-price.ts', `import { BadRequestException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { PricesController } from '../inventory/prices.controller';
import { syncExtras } from '../inventory/sync-extras';

export async function quoteVisit(db: DataSource, visitClassId: string, companyId: string, doctorId: string) {
  const [c] = await db.query('SELECT "name", "serviceId", "doctorId", "isActive" FROM "visit_classes" WHERE "id" = $1', [visitClassId]);
  if (!c || !c.isActive) throw new BadRequestException('تصنيف الكشف مش متاح');
  if (c.doctorId && c.doctorId !== doctorId) throw new BadRequestException('التصنيف ده خاص بدكتور تاني');
  const q = await new PricesController(db).quoteBasket([{ serviceId: c.serviceId, qty: 1 }], companyId);
  const unitPrice = q.lines[0].unitPrice;
  const medical = q.feeLines[0];
  return {
    visitClass: c.name as string,
    serviceId: c.serviceId as string,
    unitPrice,
    feePct: medical?.pct ?? 0,
    fee: Math.round((unitPrice + (medical?.amount ?? 0)) * 100) / 100,
  };
}

// بينزل الكشف في حساب المريض مرة واحدة، بالسعر اللي اتحفظ وقت الحجز
export async function chargeVisit(m: EntityManager, visitId: string, email: string) {
  const [v] = await m.query('SELECT "patientId", "companyId", "booking" FROM "visits" WHERE "id" = $1 FOR UPDATE', [visitId]);
  const b = v?.booking;
  if (!v?.companyId || !b?.serviceId || b.chargeId) return;
  const [s] = await m.query('SELECT "name", "category" FROM "price_list" WHERE "id" = $1', [b.serviceId]);
  if (!s) throw new BadRequestException('خدمة الكشف اتمسحت من دليل الخدمات');
  const [row] = await m.query(
    \`INSERT INTO "patient_charges" ("kind", "patientId", "visitId", "companyId", "serviceId", "category", "description", "qty", "unitPrice", "createdBy", "feePct")
     VALUES ('outpatient', $1, $2, $3, $4, $5, $6, 1, $7, $8, $9) RETURNING "id"\`,
    [v.patientId, visitId, v.companyId, b.serviceId, s.category, s.name, b.unitPrice, email, b.feePct ?? 0]);
  await m.query('UPDATE "visits" SET "booking" = "booking" || $2::jsonb WHERE "id" = $1', [visitId, JSON.stringify({ chargeId: row.id })]);
  await syncExtras(m, visitId);
}
`);

create('api/src/appointments/visit-classes.controller.ts', `import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export class VisitClassDto {
  @IsString() @MinLength(2) @MaxLength(80) name: string;
  @IsOptional() @IsUUID() doctorId?: string;
}

@Controller('visit-classes')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class VisitClassesController {
  constructor(private db: DataSource) {}

  @Get()
  @RequirePermissions(Permission.PricesManage)
  async all() {
    const [classes, doctors] = await Promise.all([
      this.db.query(\`SELECT c."id", c."name", c."isActive", c."doctorId", u."fullName" AS "doctor", s."name" AS "service"
        FROM "visit_classes" c JOIN "price_list" s ON s."id" = c."serviceId"
        LEFT JOIN "doctors" d ON d."id" = c."doctorId" LEFT JOIN "users" u ON u."id" = d."userId" ORDER BY c."name", u."fullName" NULLS FIRST\`),
      this.db.query('SELECT d."id", u."fullName" AS "name" FROM "doctors" d JOIN "users" u ON u."id" = d."userId" ORDER BY u."fullName"'),
    ]);
    return { classes, doctors };
  }

  @Post()
  @RequirePermissions(Permission.PricesManage)
  async add(@Body() d: VisitClassDto) {
    const name = d.name.trim();
    let service = 'كشف ' + name;
    if (d.doctorId) {
      const [doc] = await this.db.query('SELECT u."fullName" FROM "doctors" d JOIN "users" u ON u."id" = d."userId" WHERE d."id" = $1', [d.doctorId]);
      if (!doc) throw new BadRequestException('الدكتور مش موجود');
      service += ' - ' + doc.fullName;
    }
    const [dup] = await this.db.query('SELECT 1 AS "x" FROM "visit_classes" WHERE "name" = $1 AND "doctorId" IS NOT DISTINCT FROM $2::uuid', [name, d.doctorId ?? null]);
    if (dup) throw new BadRequestException('التصنيف موجود قبل كده');
    await this.db.transaction(async (m) => {
      await m.query(\`INSERT INTO "price_list" ("code", "name", "category", "price")
        VALUES ('VK-' || upper(substr(gen_random_uuid()::text, 1, 8)), $1, 'عيادات', 0) ON CONFLICT ("name") DO NOTHING\`, [service]);
      const [s] = await m.query('SELECT "id" FROM "price_list" WHERE "name" = $1', [service]);
      const [used] = await m.query('SELECT 1 AS "x" FROM "visit_classes" WHERE "serviceId" = $1', [s.id]);
      if (used) throw new BadRequestException('فيه تصنيف تاني بنفس اسم الخدمة');
      await m.query('INSERT INTO "visit_classes" ("name", "serviceId", "doctorId") VALUES ($1, $2, $3)', [name, s.id, d.doctorId ?? null]);
    });
    return { ok: true };
  }

  @Patch(':id')
  @RequirePermissions(Permission.PricesManage)
  async toggle(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query('UPDATE "visit_classes" SET "isActive" = NOT "isActive" WHERE "id" = $1', [id]);
    return { ok: true };
  }
}
`);

const MOD = 'api/src/appointments/appointments.module.ts';
rep(MOD, "import { BookingController } from './booking.controller';", "import { BookingController } from './booking.controller';\nimport { VisitClassesController } from './visit-classes.controller';");
rep(MOD, 'controllers: [AppointmentsController, BookingController],', 'controllers: [AppointmentsController, BookingController, VisitClassesController],');

// ===================== 3) الحجز =====================
const BK = 'api/src/appointments/booking.controller.ts';
rep(BK, "import { AppointmentsService } from './appointments.service';", "import { AppointmentsService } from './appointments.service';\nimport { chargeVisit, quoteVisit } from './visit-price';");
rep(BK, "  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) fee: number;", "  @IsUUID('all', { message: 'تصنيف الكشف مطلوب' }) visitClassId: string;\n  @IsOptional() @IsNumber() fee?: number; // السيرفر هو اللي بيحسبها");
rep(BK, "const data = (d: BookingDto) => ({ ...d, patientFee: Math.round(d.fee * d.patientPct) / 100 });",
  "const data = (d: BookingDto, q: Awaited<ReturnType<typeof quoteVisit>>) => ({ ...d, ...q, patientFee: Math.round(q.fee * d.patientPct) / 100 });");
rep(BK, "const [patients, clinics, schedules, insurers, companies] = await", "const [patients, clinics, schedules, insurers, companies, visitClasses] = await");
rep(BK, `ORDER BY "isCash" DESC, "name"'),\n`, `ORDER BY "isCash" DESC, "name"'),\n      this.db.query('SELECT "id", "name", "doctorId" FROM "visit_classes" WHERE "isActive" ORDER BY "name"'),\n`);
rep(BK, "companies, types: TYPES };", "companies, visitClasses, types: TYPES };");
rep(BK, "  // المواعيد المحجوزة للدكتور", `  @Get('price')
  @Roles(Role.Admin, Role.Receptionist, Role.Doctor, Role.Nurse)
  price(@Query('visitClassId', ParseUUIDPipe) visitClassId: string, @Query('companyId', ParseUUIDPipe) companyId: string, @Query('doctorId', ParseUUIDPipe) doctorId: string) {
    return quoteVisit(this.db, visitClassId, companyId, doctorId);
  }

  // المواعيد المحجوزة للدكتور`);
rep(BK, `a."booking"->>'visitType' AS "visitType"`, `concat_ws(' - ', a."booking"->>'visitClass', a."booking"->>'visitType') AS "visitType"`);
rep(BK, `c."name", NULL, v."booking"->>'visitType'`, `c."name", NULL, concat_ws(' - ', v."booking"->>'visitClass', v."booking"->>'visitType')`);
rep(BK, "notes: d.notes }, data(d));", "notes: d.notes }, data(d, await quoteVisit(this.db, d.visitClassId, d.companyId, d.doctorId)));");
rep(BK, `    await this.db.query(
      \`INSERT INTO "visits"`, `    const booking = data(d, await quoteVisit(this.db, d.visitClassId, d.companyId, d.doctorId));
    await this.db.transaction(async (m) => {
      const [visit] = await m.query(
      \`INSERT INTO "visits"`);
rep(BK, "VALUES ($1, 'clinic', $2, $3, $4, $5, $6, $7::jsonb)`,", "VALUES ($1, 'clinic', $2, $3, $4, $5, $6, $7::jsonb) RETURNING \"id\"`,");
rep(BK, "d.companyId, d.doctorId, JSON.stringify(data(d))]);", "d.companyId, d.doctorId, JSON.stringify(booking)]);\n      // لو المريض لسه موصلش، الكشف بينزل عند تأكيد الوصول\n      if (d.present) await chargeVisit(m, visit.id, req.user.email);\n    });");
rep(BK, "async present(@Param('id', ParseUUIDPipe) id: string) {\n    await this.db.query(", "async present(@Param('id', ParseUUIDPipe) id: string, @Req() req: U) {\n    await this.db.transaction(async (m) => {\n      await m.query(");
rep(BK, `AND "booking" IS NOT NULL\`, [id]);\n`, `AND "booking" IS NOT NULL\`, [id]);\n      await chargeVisit(m, id, req.user.email);\n    });\n`);

const VS = 'api/src/visits/visits.module.ts';
rep(VS, "import { ProfileController } from './profile.controller';", "import { ProfileController } from './profile.controller';\nimport { chargeVisit } from '../appointments/visit-price';");
rep(VS, `      await m.query('UPDATE "appointments" SET "status" = \\'completed\\' WHERE "id" = $1', [id]);`,
  `      await chargeVisit(m, visit.id, req.user.email);\n      await m.query('UPDATE "appointments" SET "status" = \\'completed\\' WHERE "id" = $1', [id]);`);

// ===================== 4) الصلاحيات =====================
const SC = 'api/src/auth/screens.ts';
rep(SC, "  'screen.visit-desk',\n", "  'screen.visit-desk',\n  'screen.visit-classes',\n");
rep(SC, "  ['GET', '/booking/taken', ['screen.appointments']],\n", `  ['GET', '/booking/taken', ['screen.appointments']],
  ['GET', '/booking/price', ['screen.appointments', 'screen.visits']],
  ['GET', '/visit-classes', ['screen.visit-classes']],
  ['POST', '/visit-classes', ['screen.visit-classes']],
  ['PATCH', '/visit-classes/:x', ['screen.visit-classes']],
`);

// ===================== 5) الواجهة =====================
const BF = 'web/src/pages/BookingForm.tsx';
rep(BF, "companies: Named[]; types: string[] }", "companies: Named[]; types: string[]; visitClasses: (Named & { doctorId: string | null })[] }");
rep(BF, "doctorId: '', visitType: '',", "doctorId: '', visitClassId: '', visitType: '',");
rep(BF, "companies: [], types: [] });", "companies: [], types: [], visitClasses: [] });\n  const [fee, setFee] = useState<number | null>(null);");
rep(BF, "  const set = (k: keyof Values, value: string)", `  useEffect(() => {
    setFee(null);
    if (!v.visitClassId || !v.companyId || !v.doctorId) return;
    let stale = false;
    api.get('/booking/price', { params: { visitClassId: v.visitClassId, companyId: v.companyId, doctorId: v.doctorId } })
      .then((r) => { if (!stale) { setFee(r.data.fee); setMsg(''); } })
      .catch((e) => { if (!stale) setMsg(errMsg(e)); });
    return () => { stale = true; };
  }, [v.visitClassId, v.companyId, v.doctorId]);

  const set = (k: keyof Values, value: string)`);
rep(BF, "? { shift: '', doctorId: '', time: '' } : {}),", "? { shift: '', doctorId: '', visitClassId: '', time: '' } : {}),");
rep(BF, "...(k === 'shift' ? { doctorId: '', time: '' } : {}),", "...(k === 'shift' ? { doctorId: '', visitClassId: '', time: '' } : {}),");
rep(BF, "...(k === 'doctorId' ? { time: '' } : {}),", "...(k === 'doctorId' ? { visitClassId: '', time: '' } : {}),");
rep(BF, "  const patientFee = (Number(v.fee) * Number(v.patientPct)) / 100;", `  // تصنيف الدكتور الخاص بياخد مكان العام اللي بنفس الاسم
  const own = opt.visitClasses.filter((c) => c.doctorId === v.doctorId);
  const classes = v.doctorId ? [...own, ...opt.visitClasses.filter((c) => !c.doctorId && !own.some((o) => o.name === c.name))] : [];
  const patientFee = ((fee ?? 0) * Number(v.patientPct)) / 100;`);
rep(BF, "fee: Number(v.fee), patientPct", "patientPct");
rep(BF, "body: Record<string, unknown> = { ...v, patientPct: Number(v.patientPct) };", "body: Record<string, unknown> = { ...v, patientPct: Number(v.patientPct) };\n    delete body.fee;");
rep(BF, "{select('visitType', 'نوع الزيارة *',", "{select('visitClassId', 'تصنيف الكشف *', named(classes))}\n        {select('visitType', 'نوع الزيارة *',");
rep(BF, "{input('fee', 'رسوم الزيارة (جنيه مصري)', { type: 'number', min: 0, step: '0.01', required: true })}",
  `<Field label="رسوم الزيارة (جنيه مصري)"><input value={fee === null ? '' : fee.toFixed(2)} readOnly /></Field>`);
rep(BF, "<button disabled={saving}", "<button disabled={saving || fee === null}");

create('web/src/pages/VisitClasses.tsx', `import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { errMsg } from './BookingForm';

interface Row { id: string; name: string; isActive: boolean; doctor: string | null; service: string }

export default function VisitClasses() {
  const [rows, setRows] = useState<Row[]>([]);
  const [doctors, setDoctors] = useState<{ id: string; name: string }[]>([]);
  const [name, setName] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => api.get('/visit-classes').then((r) => { setRows(r.data.classes); setDoctors(r.data.doctors); }).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, []);

  async function add(e: FormEvent) {
    e.preventDefault();
    setMsg('');
    try {
      await api.post('/visit-classes', { name, ...(doctorId ? { doctorId } : {}) });
      setName('');
      setDoctorId('');
      load();
    } catch (err) { setMsg(errMsg(err)); }
  }
  const toggle = (id: string) => api.patch(\`/visit-classes/\${id}\`).then(load).catch((e) => setMsg(errMsg(e)));

  return (
    <div dir="rtl" style={{ padding: 24, background: '#f1f5f9', minHeight: '100vh', color: '#0f172a' }}>
      <Link to="/">الرئيسية</Link> | <Link to="/prices">قوائم الأسعار</Link>
      <h2>تصنيفات الكشف</h2>
      <form onSubmit={add} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <input placeholder="اسم التصنيف" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
        <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
          <option value="">كل الدكاترة</option>
          {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <button>إضافة</button>
      </form>
      {msg && <p style={{ color: '#b91c1c' }}>{msg}</p>}
      <table style={{ background: 'white', width: '100%', borderRadius: 12, textAlign: 'right' }}>
        <thead><tr><th>التصنيف</th><th>الدكتور</th><th>اسم الخدمة في الأسعار</th><th>الحالة</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td>
              <td>{r.doctor ?? 'الكل'}</td>
              <td>{r.service}</td>
              <td><button onClick={() => toggle(r.id)}>{r.isActive ? 'شغال (إيقاف)' : 'موقوف (تشغيل)'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
`);

const APP = 'web/src/App.tsx';
rep(APP, "import Clinics from './pages/Clinics';", "import Clinics from './pages/Clinics';\nimport VisitClasses from './pages/VisitClasses';");
rep(APP, '<Route path="/clinics"', `<Route path="/visit-classes" element={<Protected any={['prices.manage']}><VisitClasses /></Protected>} />\n<Route path="/clinics"`);
rep('web/src/pages/Dashboard.tsx', "        ['/prices', 'قوائم الأسعار', can('prices.manage')],", "        ['/prices', 'قوائم الأسعار', can('prices.manage')],\n        ['/visit-classes', 'تصنيفات الكشف', can('prices.manage')],");
rep('web/src/pages/Permissions.tsx', "  'screen.visits': 'شاشة: العيادات والطوارئ',", "  'screen.visits': 'شاشة: العيادات والطوارئ',\n  'screen.visit-classes': 'شاشة: تصنيفات الكشف',");

// ===================== الكتابة =====================
for (const [f, content] of Object.entries(files)) {
  const s = style[f] || { bom: false, crlf: false };
  fs.writeFileSync(f, (s.bom ? '\ufeff' : '') + (s.crlf ? content.replace(/\n/g, '\r\n') : content), 'utf8');
  console.log('✔', f);
}
console.log('تم. أعد تشغيل الـ API (الـ migration بيشتغل لوحده).');
