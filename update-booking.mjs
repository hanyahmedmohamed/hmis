// تحديث الحجز: السعر حسب العيادة ونوع الكشف
// التشغيل من فولدر المشروع:  node update-booking.mjs
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';

const out = new Map();
const problems = [];

function edit(path, pairs) {
  if (!existsSync(path)) return problems.push(`ملف مش موجود: ${path}`);
  const raw = readFileSync(path, 'utf8');
  const crlf = raw.includes('\r\n');
  let s = raw.replace(/\r\n/g, '\n');
  for (const [from, to] of pairs) {
    const n = s.split(from).length - 1;
    if (n !== 1) problems.push(`${path}: السطر ده اتلقى ${n} مرة -> ${from.slice(0, 60)}`);
    else s = s.replace(from, () => to);
  }
  out.set(path, crlf ? s.replace(/\n/g, '\r\n') : s);
}
const create = (path, text) => out.set(path, text);

// 1) الداتابيز
create('api/src/migrations/1803254400000-AddClinicServices.ts', `import { MigrationInterface, QueryRunner } from 'typeorm';

// كل (عيادة + نوع كشف) = خدمة في دليل الخدمات، فسعرها بيتظبط من قوايم الأسعار والشركات
export class AddClinicServices1803254400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(\`CREATE TABLE "visit_types" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "name" varchar NOT NULL UNIQUE,
      "isActive" boolean NOT NULL DEFAULT true)\`);
    await q.query(\`INSERT INTO "visit_types" ("name") VALUES ('كشف'), ('استشارة'), ('جلسة'), ('زيارات متابعة'), ('تقييم (اول زيارة)'), ('كشف منزلي')\`);
    await q.query(\`CREATE TABLE "clinic_services" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "clinicId" uuid NOT NULL REFERENCES "clinics"("id") ON DELETE CASCADE,
      "visitTypeId" uuid NOT NULL REFERENCES "visit_types"("id") ON DELETE CASCADE,
      "serviceId" uuid NOT NULL UNIQUE REFERENCES "price_list"("id") ON DELETE CASCADE,
      "isActive" boolean NOT NULL DEFAULT true,
      UNIQUE ("clinicId", "visitTypeId"))\`);
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE "clinic_services"');
    await q.query('DROP TABLE "visit_types"');
  }
}
`);

// 2) الـ API الجديد
create('api/src/appointments/clinic-services.controller.ts', `import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

export class VisitTypeDto {
  @IsString() @MinLength(2) @MaxLength(80) name: string;
}
export class ClinicServiceDto {
  @IsUUID('all', { message: 'العيادة مطلوبة' }) clinicId: string;
  @IsUUID('all', { message: 'نوع الكشف مطلوب' }) visitTypeId: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) price?: number;
}

@Controller('clinic-services')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class ClinicServicesController {
  constructor(private db: DataSource) {}

  @Get()
  @RequirePermissions(Permission.PricesManage)
  async all() {
    const [rows, clinics, types] = await Promise.all([
      this.db.query(\`SELECT cs."id", cs."isActive", c."name" AS "clinic", t."name" AS "type", s."name" AS "service", lp."price"
        FROM "clinic_services" cs JOIN "clinics" c ON c."id" = cs."clinicId" JOIN "visit_types" t ON t."id" = cs."visitTypeId"
        JOIN "price_list" s ON s."id" = cs."serviceId"
        LEFT JOIN "list_prices" lp ON lp."serviceId" = s."id" AND lp."listId" = (SELECT "id" FROM "price_lists" WHERE "isDefault" LIMIT 1)
        ORDER BY c."name", t."name"\`),
      this.db.query('SELECT "id", "name" FROM "clinics" WHERE "isActive" ORDER BY "name"'),
      this.db.query('SELECT "id", "name", "isActive" FROM "visit_types" ORDER BY "name"'),
    ]);
    return { rows, clinics, types };
  }

  @Post()
  @RequirePermissions(Permission.PricesManage)
  async add(@Body() d: ClinicServiceDto) {
    await this.db.transaction(async (m) => {
      const [c] = await m.query('SELECT "name" FROM "clinics" WHERE "id" = $1', [d.clinicId]);
      const [t] = await m.query('SELECT "name" FROM "visit_types" WHERE "id" = $1', [d.visitTypeId]);
      if (!c || !t) throw new BadRequestException('العيادة أو نوع الكشف مش موجود');
      const [dup] = await m.query('SELECT 1 AS "x" FROM "clinic_services" WHERE "clinicId" = $1 AND "visitTypeId" = $2', [d.clinicId, d.visitTypeId]);
      if (dup) throw new BadRequestException('النوع ده متضاف للعيادة قبل كده');
      const name = t.name + ' - ' + c.name;
      await m.query(\`INSERT INTO "price_list" ("code", "name", "category", "price")
        VALUES ('CS-' || upper(substr(gen_random_uuid()::text, 1, 8)), $1, 'عيادات', $2) ON CONFLICT ("name") DO NOTHING\`, [name, d.price ?? 0]);
      const [s] = await m.query('SELECT "id" FROM "price_list" WHERE "name" = $1', [name]);
      await m.query('INSERT INTO "clinic_services" ("clinicId", "visitTypeId", "serviceId") VALUES ($1, $2, $3)', [d.clinicId, d.visitTypeId, s.id]);
      if (d.price !== undefined) {
        await m.query(\`INSERT INTO "list_prices" ("listId", "serviceId", "price") SELECT "id", $1, $2 FROM "price_lists" WHERE "isDefault"
          ON CONFLICT ("listId", "serviceId") DO UPDATE SET "price" = $2\`, [s.id, d.price]);
      }
    });
    return { ok: true };
  }

  @Post('types')
  @RequirePermissions(Permission.PricesManage)
  async addType(@Body() d: VisitTypeDto) {
    const rows = await this.db.query('INSERT INTO "visit_types" ("name") VALUES ($1) ON CONFLICT ("name") DO NOTHING RETURNING "id"', [d.name.trim()]);
    if (!rows.length) throw new BadRequestException('النوع موجود قبل كده');
    return rows[0];
  }

  @Patch('types/:id')
  @RequirePermissions(Permission.PricesManage)
  async toggleType(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query('UPDATE "visit_types" SET "isActive" = NOT "isActive" WHERE "id" = $1', [id]);
    return { ok: true };
  }

  @Patch(':id')
  @RequirePermissions(Permission.PricesManage)
  async toggle(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query('UPDATE "clinic_services" SET "isActive" = NOT "isActive" WHERE "id" = $1', [id]);
    return { ok: true };
  }
}
`);

edit('api/src/appointments/appointments.module.ts', [
  ["import { VisitClassesController } from './visit-classes.controller';", "import { ClinicServicesController } from './clinic-services.controller';"],
  ['BookingController, VisitClassesController]', 'BookingController, ClinicServicesController]'],
]);

edit('api/src/appointments/visit-price.ts', [
  [`export async function quoteVisit(db: DataSource, visitClassId: string, companyId: string, doctorId: string) {
  const [c] = await db.query('SELECT "name", "serviceId", "doctorId", "isActive" FROM "visit_classes" WHERE "id" = $1', [visitClassId]);
  if (!c || !c.isActive) throw new BadRequestException('تصنيف الكشف مش متاح');
  if (c.doctorId && c.doctorId !== doctorId) throw new BadRequestException('التصنيف ده خاص بدكتور تاني');
`, `export async function quoteVisit(db: DataSource, clinicId: string, visitTypeId: string, companyId: string) {
  const [c] = await db.query(\`SELECT t."name", cs."serviceId" FROM "clinic_services" cs JOIN "visit_types" t ON t."id" = cs."visitTypeId"
    WHERE cs."clinicId" = $1 AND cs."visitTypeId" = $2 AND cs."isActive" AND t."isActive"\`, [clinicId, visitTypeId]);
  if (!c) throw new BadRequestException('نوع الكشف ده مش متاح في العيادة دي');
`],
  ['    visitClass: c.name as string,\n', '    visitType: c.name as string,\n'],
]);

edit('api/src/appointments/booking.controller.ts', [
  ["const TYPES = ['كشف', 'جلسة', 'زيارات متابعة', 'تقييم (اول زيارة)', 'كشف منزلي'];\n", ''],
  ["  @IsIn(TYPES, { message: 'نوع الزيارة مطلوب' }) visitType: string;", "  @IsUUID('all', { message: 'نوع الكشف مطلوب' }) visitTypeId: string;"],
  ["  @IsUUID('all', { message: 'تصنيف الكشف مطلوب' }) visitClassId: string;\n", ''],
  ['IsBoolean, IsIn, IsNumber', 'IsBoolean, IsNumber'],
  ['insurers, companies, visitClasses] = await', 'insurers, companies, clinicServices] = await'],
  [`this.db.query('SELECT "id", "name", "doctorId" FROM "visit_classes" WHERE "isActive" ORDER BY "name"'),`,
    `this.db.query('SELECT cs."clinicId", t."id", t."name" FROM "clinic_services" cs JOIN "visit_types" t ON t."id" = cs."visitTypeId" WHERE cs."isActive" AND t."isActive" ORDER BY t."name"'),`],
  ['companies, visitClasses, types: TYPES };', 'companies, clinicServices };'],
  [`price(@Query('visitClassId', ParseUUIDPipe) visitClassId: string, @Query('companyId', ParseUUIDPipe) companyId: string, @Query('doctorId', ParseUUIDPipe) doctorId: string) {
    return quoteVisit(this.db, visitClassId, companyId, doctorId);`,
    `price(@Query('clinicId', ParseUUIDPipe) clinicId: string, @Query('visitTypeId', ParseUUIDPipe) visitTypeId: string, @Query('companyId', ParseUUIDPipe) companyId: string) {
    return quoteVisit(this.db, clinicId, visitTypeId, companyId);`],
  ['notes: d.notes }, data(d, await quoteVisit(this.db, d.visitClassId, d.companyId, d.doctorId)));',
    'notes: d.notes }, data(d, await quoteVisit(this.db, d.clinicId, d.visitTypeId, d.companyId)));'],
  ['const booking = data(d, await quoteVisit(this.db, d.visitClassId, d.companyId, d.doctorId));',
    'const booking = data(d, await quoteVisit(this.db, d.clinicId, d.visitTypeId, d.companyId));'],
  ['d.notes?.trim() || d.visitType,', 'd.notes?.trim() || booking.visitType,'],
]);

// تغيير اسم العيادة بيغير اسم خدماتها في الأسعار
edit('api/src/doctors/clinics.controller.ts', [
  ['[id, name, d.isActive ?? null]);\n', `[id, name, d.isActive ?? null]);
    if (name) {
      await this.db.query(\`UPDATE "price_list" s SET "name" = t."name" || ' - ' || $2::text
        FROM "clinic_services" cs JOIN "visit_types" t ON t."id" = cs."visitTypeId"
        WHERE cs."serviceId" = s."id" AND cs."clinicId" = $1\`, [id, name]);
    }
`],
]);

edit('api/src/auth/screens.ts', [
  [`  ['GET', '/visit-classes', ['screen.visit-classes']],
  ['POST', '/visit-classes', ['screen.visit-classes']],
  ['PATCH', '/visit-classes/:x', ['screen.visit-classes']],`,
  `  ['GET', '/clinic-services', ['screen.visit-classes']],
  ['POST', '/clinic-services', ['screen.visit-classes']],
  ['PATCH', '/clinic-services/:x', ['screen.visit-classes']],
  ['POST', '/clinic-services/types', ['screen.visit-classes']],
  ['PATCH', '/clinic-services/types/:x', ['screen.visit-classes']],`],
]);

// 3) الشاشات
edit('web/src/pages/BookingForm.tsx', [
  ['types: string[]; visitClasses: (Named & { doctorId: string | null })[] }', 'clinicServices: (Named & { clinicId: string })[] }'],
  ["doctorId: '', visitClassId: '', visitType: '', time: '',", "doctorId: '', visitTypeId: '', time: '',"],
  ['companies: [], types: [], visitClasses: [] });', 'companies: [], clinicServices: [] });'],
  ['if (!v.visitClassId || !v.companyId || !v.doctorId) return;', 'if (!v.clinicId || !v.visitTypeId || !v.companyId) return;'],
  ['params: { visitClassId: v.visitClassId, companyId: v.companyId, doctorId: v.doctorId }', 'params: { clinicId: v.clinicId, visitTypeId: v.visitTypeId, companyId: v.companyId }'],
  ['}, [v.visitClassId, v.companyId, v.doctorId]);', '}, [v.clinicId, v.visitTypeId, v.companyId]);'],
  [`    ...(k === 'clinicId' || k === 'date' ? { shift: '', doctorId: '', visitClassId: '', time: '' } : {}),
    ...(k === 'shift' ? { doctorId: '', visitClassId: '', time: '' } : {}),
    ...(k === 'doctorId' ? { visitClassId: '', time: '' } : {}),`,
  `    ...(k === 'clinicId' || k === 'date' ? { shift: '', doctorId: '', time: '' } : {}),
    ...(k === 'clinicId' ? { visitTypeId: '' } : {}),
    ...(k === 'shift' ? { doctorId: '', time: '' } : {}),
    ...(k === 'doctorId' ? { time: '' } : {}),`],
  [`  // تصنيف الدكتور الخاص بياخد مكان العام اللي بنفس الاسم
  const own = opt.visitClasses.filter((c) => c.doctorId === v.doctorId);
  const classes = v.doctorId ? [...own, ...opt.visitClasses.filter((c) => !c.doctorId && !own.some((o) => o.name === c.name))] : [];
`, `  const types = opt.clinicServices.filter((c) => c.clinicId === v.clinicId);
`],
  [`        {select('visitClassId', 'تصنيف الكشف *', named(classes))}
        {select('visitType', 'نوع الزيارة *', opt.types.map((t) => [t, t]))}
`, `        {select('visitTypeId', 'نوع الكشف *', named(types))}
`],
]);

create('web/src/pages/VisitClasses.tsx', `import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { errMsg } from './BookingForm';

interface Row { id: string; clinic: string; type: string; service: string; price: string | null; isActive: boolean }
interface Named { id: string; name: string }
interface Type extends Named { isActive: boolean }

export default function VisitClasses() {
  const [rows, setRows] = useState<Row[]>([]);
  const [clinics, setClinics] = useState<Named[]>([]);
  const [types, setTypes] = useState<Type[]>([]);
  const [clinicId, setClinicId] = useState('');
  const [visitTypeId, setVisitTypeId] = useState('');
  const [price, setPrice] = useState('');
  const [typeName, setTypeName] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => api.get('/clinic-services').then((r) => { setRows(r.data.rows); setClinics(r.data.clinics); setTypes(r.data.types); }).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, []);

  const run = async (request: () => Promise<unknown>, done?: () => void) => {
    setMsg('');
    try { await request(); done?.(); load(); } catch (err) { setMsg(errMsg(err)); }
  };
  const add = (e: FormEvent) => {
    e.preventDefault();
    run(() => api.post('/clinic-services', { clinicId, visitTypeId, ...(price ? { price: Number(price) } : {}) }), () => { setVisitTypeId(''); setPrice(''); });
  };
  const addType = (e: FormEvent) => {
    e.preventDefault();
    run(() => api.post('/clinic-services/types', { name: typeName }), () => setTypeName(''));
  };
  const table = { background: 'white', width: '100%', borderRadius: 12, textAlign: 'right' as const };

  return (
    <div dir="rtl" style={{ padding: 24, background: '#f1f5f9', minHeight: '100vh', color: '#0f172a' }}>
      <Link to="/">الرئيسية</Link> | <Link to="/clinics">العيادات</Link> | <Link to="/prices">قوائم الأسعار</Link>
      <h2>كشوفات العيادات وأسعارها</h2>
      {msg && <p style={{ color: '#b91c1c' }}>{msg}</p>}
      <form onSubmit={add} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <select value={clinicId} onChange={(e) => setClinicId(e.target.value)} required>
          <option value="">العيادة</option>
          {clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={visitTypeId} onChange={(e) => setVisitTypeId(e.target.value)} required>
          <option value="">نوع الكشف</option>
          {types.filter((t) => t.isActive).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <input type="number" min="0" step="0.01" placeholder="السعر في القايمة الأساسية" value={price} onChange={(e) => setPrice(e.target.value)} />
        <button>إضافة للعيادة</button>
      </form>
      <table style={table}>
        <thead><tr><th>العيادة</th><th>نوع الكشف</th><th>اسم الخدمة في الأسعار</th><th>السعر الأساسي</th><th>الحالة</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.clinic}</td><td>{r.type}</td><td>{r.service}</td><td>{r.price ?? 'من غير سعر'}</td>
              <td><button onClick={() => run(() => api.patch(\`/clinic-services/\${r.id}\`))}>{r.isActive ? 'شغال (إيقاف)' : 'موقوف (تشغيل)'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>أنواع الكشف</h3>
      <form onSubmit={addType} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <input placeholder="نوع جديد" value={typeName} onChange={(e) => setTypeName(e.target.value)} required minLength={2} />
        <button>إضافة نوع</button>
      </form>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {types.map((t) => (
          <button key={t.id} onClick={() => run(() => api.patch(\`/clinic-services/types/\${t.id}\`))}>
            {t.name} — {t.isActive ? 'شغال' : 'موقوف'}
          </button>
        ))}
      </div>
    </div>
  );
}
`);

edit('web/src/pages/Dashboard.tsx', [["'تصنيفات الكشف'", "'كشوفات العيادات وأسعارها'"]]);
edit('web/src/pages/Permissions.tsx', [["'شاشة: تصنيفات الكشف'", "'شاشة: كشوفات العيادات وأسعارها'"]]);

if (problems.length) {
  console.error('متغيرش أي حاجة. ابعتلي الرسالة دي:\n' + problems.join('\n'));
  process.exit(1);
}
for (const [path, text] of out) { writeFileSync(path, text); console.log('✔ ' + path); }
rmSync('api/src/appointments/visit-classes.controller.ts', { force: true });
console.log('تم. اقفل الـ API وشغله تاني عشان الـ migration تتنفذ.');
