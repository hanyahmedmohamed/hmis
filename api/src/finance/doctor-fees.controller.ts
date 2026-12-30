import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ArrayNotEmpty, IsArray, IsUUID } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { POSTABLE_ACCOUNTS } from './finance.module';

class PostFeesDto { @IsArray() @ArrayNotEmpty() @IsUUID('all', { each: true }) chargeIds: string[]; }
class DoctorDto { @IsUUID() doctorId: string; }

const EXPENSE = '5103'; // أتعاب الأطباء
const PAYABLE = '2103'; // مستحقات الأطباء

// كل بند خدمة على المريض، والمحصل منه، واللي اترحل قبل كده
// المحصل: الإيصال = كله. الفاتورة = حصة المريض بنسبة المدفوع + حصة الجهة لما المطالبة تتحصل
const ROWS = `
WITH c AS (
  SELECT c."id", c."createdAt", c."description", c."status", c."invoiceId", p."fullName" AS "patient",
    COALESCE(f."doctorId", c."feeDoctorId"::text, v."assignedDoctorId"::text, ap."doctorId"::text,
      a."registration"->>'doctorId', su."surgeonId") AS "doctorId",
    f."rate" AS "lockedRate", COALESCE(f."amount", 0) AS "posted",
    c."qty" * c."unitPrice" + COALESCE((SELECT sum(x."qty" * x."unitPrice") FROM "patient_charges" x
      WHERE x."parentId" = c."id" AND x."unitPrice" < 0 AND x."status" <> 'cancelled'), 0) AS "net"
  FROM "patient_charges" c
  JOIN "patients" p ON p."id" = c."patientId"
  LEFT JOIN "visits" v ON v."id" = c."visitId"
  LEFT JOIN "appointments" ap ON ap."id" = v."appointmentId"
  LEFT JOIN "admissions" a ON a."id" = c."admissionId"
  LEFT JOIN LATERAL (SELECT s."surgeonId"::text AS "surgeonId" FROM "surgeries" s
    WHERE s."patientId" = c."patientId" AND a."id" IS NOT NULL AND s."status" <> 'cancelled' AND s."startsAt" >= a."admittedAt"
      AND (a."dischargedAt" IS NULL OR s."startsAt" <= a."dischargedAt")
    ORDER BY s."startsAt" DESC LIMIT 1) su ON true
  LEFT JOIN LATERAL (SELECT max(l."doctorId"::text) AS "doctorId", max(l."rate") AS "rate", sum(l."amount") AS "amount"
    FROM "doctor_fee_lines" l WHERE l."chargeId" = c."id") f ON true
  WHERE c."parentId" IS NULL AND c."category" NOT IN ('تحاليل', 'أشعة', 'أدوية', 'مستلزمات')
), x AS (
  SELECT c.*, CASE
      WHEN c."status" = 'cancelled' THEN 0
      WHEN c."status" = 'paid' THEN c."net"
      WHEN i."id" IS NOT NULL AND i."status"::text <> 'void' THEN
        CASE WHEN i."total" > i."insurerShare"
          THEN GREATEST(c."net" - s."company", 0) * LEAST(i."paid" / (i."total" - i."insurerShare"), 1) ELSE 0 END
        + CASE WHEN i."insurerCollectedAt" IS NOT NULL THEN s."company" ELSE 0 END
      ELSE 0 END AS "collected"
  FROM c
  LEFT JOIN "invoices" i ON i."id" = c."invoiceId"
  LEFT JOIN LATERAL (SELECT COALESCE((i."companyByLine"->>(c."id"::text))::numeric / 100,
    c."net" * i."insurerShare" / NULLIF(i."total", 0), 0) AS "company") s ON true
), y AS (
  SELECT x.*, u."fullName" AS "doctor", COALESCE(x."lockedRate", ex."rate", df."rate") AS "rate"
  FROM x
  LEFT JOIN "doctors" d ON d."id"::text = x."doctorId"
  LEFT JOIN "users" u ON u."id" = d."userId"
  LEFT JOIN LATERAL (SELECT r."rate" FROM "finance_records" r WHERE r."type" = 'doctor-exceptions' AND r."status" <> 'rejected'
    AND r."party" = u."fullName" AND r."title" = x."description" AND r."date" <= x."createdAt"::date
    ORDER BY r."date" DESC, r."createdAt" DESC LIMIT 1) ex ON true
  LEFT JOIN LATERAL (SELECT r."rate" FROM "finance_records" r WHERE r."type" = 'doctor-rates' AND r."status" <> 'rejected'
    AND r."party" = u."fullName" AND r."date" <= x."createdAt"::date
    ORDER BY r."date" DESC, r."createdAt" DESC LIMIT 1) df ON true
), z AS (
  SELECT y.*, round(y."collected" * COALESCE(y."rate", 0) / 100, 2) - y."posted" AS "due" FROM y
)
SELECT "id", to_char("createdAt" AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS "date", "patient", "description",
  "doctorId", "doctor", "net"::float AS "net", round("collected", 2)::float AS "collected",
  "rate"::float AS "rate", "posted"::float AS "posted", "due"::float AS "due"
FROM z
WHERE ("due" <> 0 OR ("rate" IS NULL AND "collected" > 0))
  AND ($1::text IS NULL OR ("createdAt" AT TIME ZONE 'Africa/Cairo')::date >= $1::date)
  AND ($2::text IS NULL OR ("createdAt" AT TIME ZONE 'Africa/Cairo')::date <= $2::date)
  AND ($3::text IS NULL OR "doctorId" = $3)
  AND ($4::uuid[] IS NULL OR "id" = ANY($4::uuid[]))
ORDER BY "createdAt" LIMIT 500`;

type Row = { id: string; doctorId: string | null; rate: number | null; due: number };

@Controller('finance/post-doctor-fees')
@UseGuards(AuthGuard('jwt'))
export class DoctorFeesController {
  constructor(private db: DataSource) {}

  @Get()
  list(@Query('from') from?: string, @Query('to') to?: string, @Query('doctorId') doctorId?: string) {
    return this.db.query(ROWS, [from || null, to || null, doctorId || null, null]);
  }

  @Get('lookups')
  async lookups() {
    const [doctors, services] = await Promise.all([
      this.db.query('SELECT d."id", u."fullName" AS "name" FROM "doctors" d JOIN "users" u ON u."id" = d."userId" ORDER BY u."fullName"'),
      this.db.query('SELECT DISTINCT "name" FROM "price_list" ORDER BY "name"'),
    ]);
    return { doctors, services };
  }

  @Patch(':id/doctor')
  async setDoctor(@Param('id', ParseUUIDPipe) id: string, @Body() d: DoctorDto) {
    await this.db.transaction(async (m) => {
      await this.lock(m);
      const [posted] = await m.query('SELECT 1 FROM "doctor_fee_lines" WHERE "chargeId" = $1 LIMIT 1', [id]);
      if (posted) throw new BadRequestException('البند اترحل منه أتعاب، مينفعش تغير الدكتور');
      await m.query('UPDATE "patient_charges" SET "feeDoctorId" = $2 WHERE "id" = $1', [id, d.doctorId]);
    });
    return { ok: true };
  }

  @Post()
  async post(@Body() d: PostFeesDto, @Req() req: { user: { email: string } }) {
    return this.db.transaction(async (m) => {
      await this.lock(m);
      // الحساب بيتعاد هنا، مش بناخد مبالغ من الشاشة
      const rows: Row[] = (await m.query(ROWS, [null, null, null, d.chargeIds])).filter((r: Row) => r.doctorId && r.rate !== null && r.due !== 0);
      const cents = rows.reduce((s, r) => s + Math.round(r.due * 100), 0);
      if (!cents) throw new BadRequestException('مفيش أتعاب تترحل (أو الصافي صفر)');

      const [day] = await m.query(`SELECT to_char(now() AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS "d"`);
      const [closed] = await m.query('SELECT 1 FROM "finance_closed_periods" WHERE "month" = $1', [day.d.slice(0, 7)]);
      if (closed) throw new BadRequestException('الفترة المالية دي مقفولة');

      const accounts = (await m.query(POSTABLE_ACCOUNTS)) as { name: string }[];
      const account = (code: string) => {
        const a = accounts.find((x) => x.name.startsWith(code + ' - '));
        if (!a) throw new BadRequestException('الحساب ' + code + ' مش موجود كحساب فرعي في دليل الحسابات');
        return a.name;
      };
      const amount = Math.abs(cents) / 100;
      // لو المرتجعات أكبر من المستحق القيد بيتعكس
      const lines = [
        { account: account(cents > 0 ? EXPENSE : PAYABLE), debit: amount, credit: 0 },
        { account: account(cents > 0 ? PAYABLE : EXPENSE), debit: 0, credit: amount },
      ];
      const [entry] = await m.query(
        `INSERT INTO "finance_records" ("type", "date", "title", "amount", "lines", "status", "createdBy", "decidedBy")
         VALUES ('journal', $1, $2, $3, $4, 'approved', $5, $5) RETURNING "id"`,
        [day.d, 'ترحيل أتعاب الأطباء ' + day.d, amount, JSON.stringify(lines), req.user.email]);
      for (const r of rows) {
        await m.query('INSERT INTO "doctor_fee_lines" ("chargeId", "doctorId", "journalId", "rate", "amount") VALUES ($1, $2, $3, $4, $5)',
          [r.id, r.doctorId, entry.id, r.rate, r.due]);
      }
      return { count: rows.length, amount: cents / 100 };
    });
  }

  // بيمنع ترحيل نفس البند مرتين في نفس اللحظة
  private lock(m: EntityManager) {
    return m.query(`SELECT pg_advisory_xact_lock(hashtext('doctor-fees'))`);
  }
}
