import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsBoolean, IsDateString, IsIn, IsNumber, IsOptional, IsString, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { DataSource } from 'typeorm';
import { decideRecord } from './decide-record';
import { leaveBalance, registerLeave } from './leave-balance';
import { computePay } from './payroll';
import { ReportController } from './report.controller';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class MyRequestDto {
  @IsIn(['leave-request', 'missions', 'permits', 'shift-change', 'advances']) type: string;
  @IsString() @MinLength(2) @MaxLength(500) title: string;
  @Matches(DAY) @IsDateString({ strict: true }) fromDate: string;
  @IsOptional() @Matches(DAY) @IsDateString({ strict: true }) toDate?: string;
  @IsOptional() @IsNumber() @Min(1) amount?: number;
}

export class MyDecisionDto {
  @IsBoolean() approve: boolean;
}

// طلبات الموظفين اللي المدير المباشر بتاعهم في ملفهم هو أنا
const TEAM = `FROM "hr_records" r JOIN "employees" e ON e."id" = r."employeeId"
  WHERE e."profile"->>'manager' = $1 AND e."id"::text <> $1 AND r."status" = 'pending'
    AND r."type" IN ('leave-request', 'missions', 'permits', 'shift-change', 'advances')`;

type AuthReq = { user: { id: string; username: string } };

// كل حاجة هنا بتخص الموظف المربوط بالمستخدم الداخل بس
@Controller('my')
@UseGuards(AuthGuard('jwt'))
export class MyController {
  constructor(private db: DataSource, private report: ReportController) {}

  private async me(userId: string) {
    const [e] = await this.db.query(
      `SELECT e."id", e."code", e."fullName", e."jobTitle", e."department", e."isActive", e."baseSalary",
         (SELECT b."fullName" FROM "employees" b WHERE b."id"::text = e."profile"->>'manager') AS "manager"
       FROM "employees" e WHERE e."userId" = $1`, [userId]);
    if (!e) throw new NotFoundException('حسابك مش مربوط بموظف. اطلب من مدير النظام يضيف رقم الموظف');
    return e;
  }

  @Get()
  async summary(@Req() req: AuthReq, @Query('month') month: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException('الشهر غير صحيح');
    const { baseSalary, ...employee } = await this.me(req.user.id);
    const args = [employee.id, `${month}-01`];
    const [{ count }] = await this.db.query(`SELECT COUNT(*)::int AS "count" FROM "employees" WHERE "profile"->>'manager' = $1`, [employee.id]);
    const team = await this.db.query(`SELECT r."id", r."type", r."title", r."amount", r."fromDate"::text AS "fromDate",
      r."toDate"::text AS "toDate", e."fullName" AS "employee" ${TEAM} ORDER BY r."createdAt"`, [employee.id]);
    const inMonth = (c: string) => `${c} >= $2::date AND ${c} < $2::date + interval '1 month'`;
    const [attendance, leaves, requests, holidays, rows, balance] = await Promise.all([
      this.db.query(`SELECT "shiftDate"::text AS "date", to_char("checkIn" AT TIME ZONE 'Africa/Cairo', 'HH24:MI') AS "in",
        to_char("checkOut" AT TIME ZONE 'Africa/Cairo', 'HH24:MI') AS "out", "lateMinutes" AS "late"
        FROM "attendance" WHERE "employeeId" = $1 AND ${inMonth('"shiftDate"')} ORDER BY "shiftDate"`, args),
      this.db.query(`SELECT "date"::text AS "date" FROM "leaves" WHERE "employeeId" = $1 AND ${inMonth('"date"')} ORDER BY "date"`, args),
      this.db.query(`SELECT "id", "type", "title", "amount", "status", "fromDate"::text AS "fromDate", "toDate"::text AS "toDate",
        "createdAt" FROM "hr_records" WHERE "employeeId" = $1 ORDER BY "createdAt" DESC LIMIT 200`, [employee.id]),
      this.db.query(`SELECT "title", "fromDate"::text AS "fromDate", "toDate"::text AS "toDate" FROM "hr_records"
        WHERE "type" = 'holidays' AND "status" <> 'rejected' AND "fromDate" >= date_trunc('year', $1::date) ORDER BY "fromDate"`, [`${month}-01`]),
      this.report.monthly(month),
      leaveBalance(this.db.manager, employee.id, Number(month.slice(0, 4))),
    ]);
    const row = rows.find((r) => r.employeeId === employee.id);
    return { isManager: count > 0, team, employee, attendance, leaves, requests, holidays, balance, pay: row ? computePay(baseSalary, row) : null };
  }

  @Patch('approvals/:id')
  async decide(@Req() req: AuthReq, @Param('id', ParseUUIDPipe) id: string, @Body() d: MyDecisionDto) {
    const me = await this.me(req.user.id);
    if (!me.isActive) throw new ForbiddenException('حسابك الوظيفى موقوف');
    const [mine] = await this.db.query(`SELECT 1 ${TEAM} AND r."id" = $2`, [me.id, id]);
    if (!mine || !(await decideRecord(this.db, id, d.approve, req.user.username))) {
      throw new ForbiddenException('الطلب ده مش في انتظار موافقتك');
    }
    return { ok: true };
  }

  @Post('requests')
  async request(@Req() req: AuthReq, @Body() d: MyRequestDto) {
    const e = await this.me(req.user.id);
    const to = d.toDate || d.fromDate;
    if (to < d.fromDate) throw new BadRequestException('تاريخ النهاية قبل البداية');
    if (d.type === 'advances' && !d.amount) throw new BadRequestException('اكتب قيمة السلفة');
    if (d.type === 'leave-request') {
      // تجربة التسجيل وبعدين التراجع، عشان الموظف يعرف لو الرصيد مايكفيش
      const q = this.db.createQueryRunner();
      await q.startTransaction();
      try {
        await registerLeave(q.manager, e.id, d.fromDate, to);
      } finally {
        await q.rollbackTransaction();
        await q.release();
      }
    }
    await this.db.query(
      `INSERT INTO "hr_records" ("type", "employeeId", "title", "fromDate", "toDate", "amount", "createdBy")
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [d.type, e.id, d.title, d.fromDate, to, d.amount ?? null, req.user.username]);
    return { ok: true };
  }
}
