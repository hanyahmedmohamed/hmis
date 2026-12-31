// كارت بيانات المريض في شاشة حساب الداخلي (/charges-in)
// التشغيل من فولدر المشروع:  node apply-patient-card.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const edits = [];
const edit = (file, find, replace, mark) => edits.push({ file, find, replace, mark });

const SERVICE = 'api/src/wards/wards.service.ts';
const CONTROLLER = 'api/src/wards/wards.controller.ts';
const SCREENS = 'api/src/auth/screens.ts';
const PAGE = 'web/src/pages/Charges.tsx';

edit(SERVICE, `  // الحساب لحد دلوقتي (قبل الخروج)
`, `  // كارت المريض في شاشة حساب الداخلي
  async summary(admissionId: string) {
    const [head] = await this.dataSource.query(
      \`SELECT p."fullName", p."mrn", p."gender", a."encounterNo", a."admittedAt", a."dischargedAt",
              a."registration"->>'checkOut' AS "expectedOut",
              date_part('year', age(a."admittedAt"::date, p."dob"))::int AS "years",
              date_part('month', age(a."admittedAt"::date, p."dob"))::int AS "months",
              co."name" AS "companyName", r."name" AS "room", b."number" AS "bed", a."operation",
              COALESCE(u1."fullName", (
                SELECT su."fullName" FROM "surgeries" s JOIN "doctors" sd ON sd."id" = s."surgeonId" JOIN "users" su ON su."id" = sd."userId"
                WHERE s."patientId" = a."patientId" AND s."startsAt" >= a."admittedAt" AND s."status" <> 'cancelled'
                  AND (a."dischargedAt" IS NULL OR s."startsAt" <= a."dischargedAt")
                ORDER BY s."startsAt" LIMIT 1)) AS "doctorName",
              a."registration"->>'secondDoctorId' AS "secondDoctorId"
       FROM "admissions" a JOIN "patients" p ON p."id" = a."patientId"
       JOIN "beds" b ON b."id" = a."bedId" JOIN "rooms" r ON r."id" = b."roomId"
       LEFT JOIN "companies" co ON co."id" = a."companyId"
       LEFT JOIN "doctors" d1 ON d1."id"::text = a."registration"->>'doctorId'
       LEFT JOIN "users" u1 ON u1."id" = d1."userId"
       WHERE a."id" = $1\`, [admissionId]);
    if (!head) throw new NotFoundException('الدخول غير موجود');
    const doctors = await this.dataSource.query(
      'SELECT d."id", u."fullName" AS "name" FROM "doctors" d JOIN "users" u ON u."id" = d."userId" ORDER BY u."fullName"');

    const { lines } = await this.shares(admissionId);
    const insurer = lines.reduce((s, l) => s + Math.round(l.company * 100), 0);
    const patient = lines.reduce((s, l) => s + Math.round(l.total * 100), 0) - insurer;
    const discount = 0; // لسه مفيش خصم على الدخول في النظام
    const paid = await this.depositBalance(this.dataSource.manager, admissionId);
    const due = patient - discount;
    const { operation, ...rest } = head;
    return {
      ...rest,
      operations: ((operation ?? []) as { name: string }[]).map((o) => o.name),
      doctors,
      patientShare: patient / 100,
      insurerShare: insurer / 100,
      discount: discount / 100,
      due: due / 100,
      paid: paid / 100,
      remaining: (due - paid) / 100,
    };
  }

  async setSecondDoctor(admissionId: string, doctorId: string | null) {
    if (doctorId) {
      const [d] = await this.dataSource.query('SELECT "id" FROM "doctors" WHERE "id" = $1', [doctorId]);
      if (!d) throw new NotFoundException('الطبيب غير موجود');
    }
    const rows = await this.dataSource.query(
      \`WITH u AS (UPDATE "admissions" SET "registration" = COALESCE("registration", '{}'::jsonb) || $2::jsonb
         WHERE "id" = $1 AND "dischargedAt" IS NULL RETURNING "id") SELECT "id" FROM u\`,
      [admissionId, JSON.stringify({ secondDoctorId: doctorId })]);
    if (!rows.length) throw new BadRequestException('مفيش دخول مفتوح');
    return { ok: true };
  }

  // الحساب لحد دلوقتي (قبل الخروج)
`, 'async summary(admissionId');

edit(CONTROLLER, `  @Post('admissions')
`, `  @Get('admissions/:id/summary')
  @Roles(Role.Admin, Role.Receptionist)
  summary(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.summary(id);
  }

  @Post('admissions/:id/second-doctor')
  @Roles(Role.Admin, Role.Receptionist)
  secondDoctor(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SecondDoctorDto) {
    return this.service.setSecondDoctor(id, dto.doctorId ?? null);
  }

  @Post('admissions')
`, "admissions/:id/summary");

edit(CONTROLLER, `@Controller()
`, `export class SecondDoctorDto {
  @IsOptional() @IsUUID() doctorId?: string | null;
}

@Controller()
`, 'class SecondDoctorDto');

edit(CONTROLLER, `import { AuthGuard } from '@nestjs/passport';
`, `import { AuthGuard } from '@nestjs/passport';
import { IsOptional, IsUUID } from 'class-validator';
`, "from 'class-validator'");

edit(SCREENS, `  ['GET', '/admissions/:x/shares', ['screen.wards', 'screen.charges-in']],
`, `  ['GET', '/admissions/:x/shares', ['screen.wards', 'screen.charges-in']],
  ['GET', '/admissions/:x/summary', ['screen.wards', 'screen.charges-in']],
  ['POST', '/admissions/:x/second-doctor', ['screen.wards', 'screen.charges-in']],
`, '/admissions/:x/summary');

edit(PAGE, `const STATUS: Record<string, string>`, `interface Summary {
  fullName: string; mrn: string; gender: string; years: number; months: number; encounterNo: string; companyName: string | null;
  admittedAt: string; dischargedAt: string | null; expectedOut: string | null; room: string; bed: string;
  doctorName: string | null; secondDoctorId: string | null; doctors: { id: string; name: string }[]; operations: string[];
  patientShare: number; insurerShare: number; discount: number; due: number; paid: number; remaining: number;
}
const when = (d: string | null) => (d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

const STATUS: Record<string, string>`, 'interface Summary');

edit(PAGE, `  const enc = encs.find((e) => e.id === refId);
`, `  const enc = encs.find((e) => e.id === refId);
  const [info, setInfo] = useState<Summary | null>(null);
  const [infoKey, setInfoKey] = useState(0);
  useEffect(() => {
    setInfo(null);
    if (kind !== 'inpatient' || !canPay || !refId) return;
    let current = true;
    api.get(\`/admissions/\${refId}/summary\`)
      .then((r) => { if (current) setInfo(r.data); })
      .catch((e) => { if (current) setMsg(errMsg(e)); });
    return () => { current = false; };
  }, [kind, canPay, refId, charges, infoKey]);
  async function setSecondDoctor(doctorId: string) {
    try {
      await api.post(\`/admissions/\${refId}/second-doctor\`, { doctorId: doctorId || null });
      setInfoKey((k) => k + 1);
    } catch (e) { setMsg(errMsg(e)); }
  }
`, 'setInfoKey');

edit(PAGE, `      {enc && (
        <>
`, `      {enc && (
        <>
          {info && (
            <div style={{ border: '1px solid #d1d5db', borderRadius: 8, padding: 12, marginTop: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                <div>اسم المريض: <b>{info.fullName}</b></div>
                <div>رقم المريض: <b>{info.mrn}</b></div>
                <div>النوع / السن: <b>{/^m/i.test(info.gender) ? 'ذكر' : 'أنثى'} <bdi dir="ltr">{info.years} Y {info.months} M</bdi></b></div>
                <div>رقم الزيارة: <b>{info.encounterNo}</b></div>
                <div>التعاقد "الشركة": <b>{info.companyName ?? '—'}</b></div>
                <div>الدخول: <b><bdi dir="ltr">{when(info.admittedAt)}</bdi></b></div>
                <div>{info.dischargedAt ? 'الخروج' : 'الخروج المتوقع'}: <b><bdi dir="ltr">{when(info.dischargedAt ?? info.expectedOut)}</bdi></b></div>
                <div>الغرفة: <b>{info.room}</b> <small>(سرير {info.bed})</small></div>
                <div>الدكتور: <b>{info.doctorName ?? '—'}</b></div>
                <div>الدكتور الثاني:{' '}
                  <select value={info.secondDoctorId ?? ''} onChange={(e) => setSecondDoctor(e.target.value)} style={{ padding: 4 }}>
                    <option value="">—</option>
                    {info.doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </select>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>العملية: <b>{info.operations.join(' + ') || '—'}</b></div>
              </div>
              <hr />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                <span>إجمالي حصة المريض: <b>{money(info.patientShare)}</b></span>
                <span>إجمالي حصة شركة التأمين: <b>{money(info.insurerShare)}</b></span>
                <span>الخصم: <b>{money(info.discount)}</b></span>
                <span>المبلغ المطلوب: <b>{money(info.due)}</b></span>
                <span>المدفوع: <b>{money(info.paid)}</b></span>
                <span>المبلغ المتبقي: <b style={{ color: info.remaining > 0 ? '#dc2626' : '#16a34a' }}><bdi dir="ltr">{money(info.remaining)}</bdi></b></span>
              </div>
            </div>
          )}
`, 'info.fullName');

// بنتأكد من كل الأماكن الأول، ولو أي واحد ناقص مفيش ولا ملف بيتغير
const files = new Map();
const missing = [];
for (const e of edits) {
  if (!files.has(e.file)) {
    const raw = readFileSync(e.file, 'utf8');
    files.set(e.file, { crlf: raw.includes('\r\n'), text: raw.replace(/\r\n/g, '\n'), changed: false });
  }
  const f = files.get(e.file);
  if (f.text.includes(e.mark)) continue; // متطبق قبل كده
  if (!f.text.includes(e.find)) { missing.push(`${e.file}: ${e.find.trim().split('\n')[0]}`); continue; }
  f.text = f.text.replace(e.find, () => e.replace);
  f.changed = true;
}
if (missing.length) {
  console.error('متغيرش أي حاجة. الأماكن دي مش موجودة:\n' + missing.join('\n'));
  process.exit(1);
}
for (const [name, f] of files) {
  if (!f.changed) { console.log('من غير تغيير:', name); continue; }
  writeFileSync(name, f.crlf ? f.text.replace(/\n/g, '\r\n') : f.text);
  console.log('اتعدل:', name);
}
