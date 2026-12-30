import { BadRequestException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

// الرصيد = أيام الخطة + المرحّل المعتمد للسنة - أيام الأجازة المسجلة (من غير الأجازة الأسبوعية والعطلات الرسمية)
export async function leaveBalance(m: EntityManager, employeeId: string, year: number) {
  const [r] = await m.query(
    `SELECT e."profile"->>'leavePlan' AS "plan",
       CASE WHEN COALESCE(NULLIF(e."profile"->>'leaveAfterMonths', '')::numeric, 0) > 0
         THEN to_char(NULLIF(e."profile"->>'hireDate', '')::date
           + make_interval(months => ceil((e."profile"->>'leaveAfterMonths')::numeric)::int), 'YYYY-MM-DD') END AS "allowedFrom",
       (SELECT p."amount" FROM "hr_records" p WHERE p."type" = 'leave-plans' AND p."status" <> 'rejected'
          AND p."title" = e."profile"->>'leavePlan' ORDER BY p."createdAt" DESC LIMIT 1) AS "days",
       (SELECT COALESCE(SUM(c."amount"), 0) FROM "hr_records" c WHERE c."type" = 'carry-over'
          AND c."status" = 'approved' AND c."employeeId" = e."id" AND trim(c."title") = $2::int::text) AS "carried",
       (SELECT COUNT(*) FROM "leaves" l WHERE l."employeeId" = e."id" AND EXTRACT(YEAR FROM l."date") = $2::int
          AND CASE WHEN EXISTS (SELECT 1 FROM "work_schedules" w WHERE w."employeeId" = e."id")
                THEN EXISTS (SELECT 1 FROM "work_schedules" w WHERE w."employeeId" = e."id" AND w."dayOfWeek" = EXTRACT(DOW FROM l."date"))
                ELSE NOT COALESCE(e."profile"->'daysOff', '[5]'::jsonb) @> to_jsonb(EXTRACT(DOW FROM l."date")::int) END
          AND (COALESCE(e."profile"->>'noHolidays', 'false') = 'true' OR NOT EXISTS (
                SELECT 1 FROM "hr_records" h WHERE h."type" = 'holidays' AND h."status" <> 'rejected'
                AND l."date" BETWEEN h."fromDate" AND COALESCE(h."toDate", h."fromDate")))) AS "used"
     FROM "employees" e WHERE e."id" = $1`,
    [employeeId, year],
  );
  const days = r.days === null ? null : Number(r.days);
  const carried = Number(r.carried);
  const used = Number(r.used);
  return {
    year, plan: r.plan as string | null, allowedFrom: r.allowedFrom as string | null, days, carried, used,
    remaining: days === null ? null : days + carried - used,
  };
}

// لازم يتنادى جوه transaction
export async function registerLeave(m: EntityManager, employeeId: string, from: string, to: string) {
  const length = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (!(length >= 0 && length <= 60)) throw new BadRequestException('الفترة غير صحيحة');
  const years = [...new Set([from, to].map((d) => Number(d.slice(0, 4))))];
  // قفل صف الموظف عشان تسجيلين في نفس الوقت مايعدّوش الرصيد
  await m.query(`SELECT 1 FROM "employees" WHERE "id" = $1 FOR UPDATE`, [employeeId]);
  const before = await Promise.all(years.map((y) => leaveBalance(m, employeeId, y)));
  const { allowedFrom } = before[0];
  if (allowedFrom && from < allowedFrom) throw new BadRequestException(`الأجازة مسموحة من ${allowedFrom}`);
  await m.query(
    `INSERT INTO "leaves" SELECT $1, d::date FROM generate_series($2::date, $3::date, '1 day') d ON CONFLICT DO NOTHING`,
    [employeeId, from, to],
  );
  for (const [i, year] of years.entries()) {
    const after = await leaveBalance(m, employeeId, year);
    if (after.remaining !== null && after.remaining < 0 && after.used > before[i].used) {
      throw new BadRequestException(`الرصيد مايكفيش: المتبقي ${before[i].remaining} يوم في ${year}، والمطلوب ${after.used - before[i].used}`);
    }
  }
}
