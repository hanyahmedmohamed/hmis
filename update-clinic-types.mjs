// كل عيادة بينزلها الـ 6 أنواع كشف تلقائي
// بيتشغل بعد update-booking.mjs، من فولدر المشروع:  node update-clinic-types.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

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

if (!existsSync('api/src/appointments/clinic-services.controller.ts')) {
  console.error('شغل update-booking.mjs الأول.');
  process.exit(1);
}

// 1) الـ 6 أنواع بتنزل تلقائي مع كل عيادة
create('api/src/migrations/1803340800000-AutoClinicServices.ts', `import { MigrationInterface, QueryRunner } from 'typeorm';

const TYPES = "'كشف', 'استشارة', 'جلسة', 'زيارات متابعة', 'تقييم (اول زيارة)', 'كشف منزلي'";

export class AutoClinicServices1803340800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(\`INSERT INTO "visit_types" ("name") SELECT unnest(ARRAY[\${TYPES}]) ON CONFLICT ("name") DO NOTHING\`);
    await q.query(\`UPDATE "visit_types" SET "isActive" = ("name" IN (\${TYPES}))\`);

    await q.query(\`CREATE FUNCTION add_clinic_services(cid uuid) RETURNS void AS $$
      DECLARE t record; full_name varchar; sid uuid;
      BEGIN
        FOR t IN SELECT "id", "name" FROM "visit_types" WHERE "name" IN (\${TYPES}) LOOP
          CONTINUE WHEN EXISTS (SELECT 1 FROM "clinic_services" WHERE "clinicId" = cid AND "visitTypeId" = t."id");
          SELECT t."name" || ' - ' || "name" INTO full_name FROM "clinics" WHERE "id" = cid;
          INSERT INTO "price_list" ("code", "name", "category", "price")
            VALUES ('CS-' || upper(substr(gen_random_uuid()::text, 1, 8)), full_name, 'عيادات', 0) ON CONFLICT ("name") DO NOTHING;
          SELECT "id" INTO sid FROM "price_list" WHERE "name" = full_name;
          INSERT INTO "clinic_services" ("clinicId", "visitTypeId", "serviceId") VALUES (cid, t."id", sid) ON CONFLICT DO NOTHING;
        END LOOP;
      END $$ LANGUAGE plpgsql\`);

    await q.query(\`CREATE FUNCTION on_clinic_insert() RETURNS trigger AS $$
      BEGIN PERFORM add_clinic_services(NEW."id"); RETURN NEW; END $$ LANGUAGE plpgsql\`);
    await q.query(\`CREATE TRIGGER clinic_services_auto AFTER INSERT ON "clinics" FOR EACH ROW EXECUTE FUNCTION on_clinic_insert()\`);

    // العيادات الموجودة
    await q.query('SELECT add_clinic_services("id") FROM "clinics"');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TRIGGER clinic_services_auto ON "clinics"');
    await q.query('DROP FUNCTION on_clinic_insert()');
    await q.query('DROP FUNCTION add_clinic_services(uuid)');
  }
}
`);

// 2) الشاشة والـ API: عرض وإيقاف بس
create('api/src/appointments/clinic-services.controller.ts', `import { Controller, Get, Param, ParseUUIDPipe, Patch, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { DataSource } from 'typeorm';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { Permission } from '../users/permission.enum';

@Controller('clinic-services')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class ClinicServicesController {
  constructor(private db: DataSource) {}

  @Get()
  @RequirePermissions(Permission.PricesManage)
  async all() {
    return this.db.query(\`SELECT cs."id", cs."isActive", c."name" AS "clinic", t."name" AS "type", s."name" AS "service", lp."price"
        FROM "clinic_services" cs JOIN "clinics" c ON c."id" = cs."clinicId" JOIN "visit_types" t ON t."id" = cs."visitTypeId"
        JOIN "price_list" s ON s."id" = cs."serviceId"
        LEFT JOIN "list_prices" lp ON lp."serviceId" = s."id" AND lp."listId" = (SELECT "id" FROM "price_lists" WHERE "isDefault" LIMIT 1)
        ORDER BY c."name", t."name"\`);
  }

  @Patch(':id')
  @RequirePermissions(Permission.PricesManage)
  async toggle(@Param('id', ParseUUIDPipe) id: string) {
    await this.db.query('UPDATE "clinic_services" SET "isActive" = NOT "isActive" WHERE "id" = $1', [id]);
    return { ok: true };
  }
}
`);

create('web/src/pages/VisitClasses.tsx', `import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { errMsg } from './BookingForm';

interface Row { id: string; clinic: string; type: string; service: string; price: string | null; isActive: boolean }

export default function VisitClasses() {
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState('');

  const load = () => api.get('/clinic-services').then((r) => { setRows(r.data); }).catch((e) => setMsg(errMsg(e)));
  useEffect(() => { load(); }, []);

  const toggle = (id: string) => api.patch(\`/clinic-services/\${id}\`).then(load).catch((e) => setMsg(errMsg(e)));
  const table = { background: 'white', width: '100%', borderRadius: 12, textAlign: 'right' as const };

  return (
    <div dir="rtl" style={{ padding: 24, background: '#f1f5f9', minHeight: '100vh', color: '#0f172a' }}>
      <Link to="/">الرئيسية</Link> | <Link to="/clinics">العيادات</Link> | <Link to="/prices">قوائم الأسعار</Link>
      <h2>كشوفات العيادات وأسعارها</h2>
      {msg && <p style={{ color: '#b91c1c' }}>{msg}</p>}
      <p>أنواع الكشف بتنزل تلقائي مع أي عيادة جديدة. الأسعار بتتظبط من قوائم الأسعار والشركات.</p>
      <table style={table}>
        <thead><tr><th>العيادة</th><th>نوع الكشف</th><th>اسم الخدمة في الأسعار</th><th>السعر الأساسي</th><th>الحالة</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.clinic}</td><td>{r.type}</td><td>{r.service}</td><td>{r.price ?? 'من غير سعر'}</td>
              <td><button onClick={() => toggle(r.id)}>{r.isActive ? 'شغال (إيقاف)' : 'موقوف (تشغيل)'}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
`);

edit('api/src/auth/screens.ts', [
  [`  ['POST', '/clinic-services', ['screen.visit-classes']],\n`, ''],
  [`  ['POST', '/clinic-services/types', ['screen.visit-classes']],
  ['PATCH', '/clinic-services/types/:x', ['screen.visit-classes']],`, ''],
]);

if (problems.length) {
  console.error('متغيرش أي حاجة. ابعتلي الرسالة دي:\n' + problems.join('\n'));
  process.exit(1);
}
for (const [path, text] of out) { writeFileSync(path, text); console.log('✔ ' + path); }
console.log('تم. اقفل الـ API وشغله تاني عشان الـ migration تتنفذ.');
