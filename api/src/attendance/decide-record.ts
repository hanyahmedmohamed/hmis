import { DataSource } from 'typeorm';
import { registerLeave } from './leave-balance';

// اعتماد أو رفض سجل معلّق. اعتماد طلب الأجازة بيسجلها ويخصمها من الرصيد
export function decideRecord(db: DataSource, id: string, approve: boolean, by: string) {
  return db.transaction(async (m) => {
    const [r] = await m.query(
      `SELECT "type", "employeeId", "fromDate"::text AS "from", "toDate"::text AS "to"
       FROM "hr_records" WHERE "id" = $1 AND "status" = 'pending' FOR UPDATE`, [id]);
    if (!r) return false;
    if (approve && r.type === 'leave-request') await registerLeave(m, r.employeeId, r.from, r.to ?? r.from);
    await m.query(`UPDATE "hr_records" SET "status" = $1, "decidedBy" = $2 WHERE "id" = $3`,
      [approve ? 'approved' : 'rejected', by, id]);
    return true;
  });
}
