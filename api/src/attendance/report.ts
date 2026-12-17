export type ShiftDay = { dayOfWeek: number };
export type Rec = {
  shiftDate: string;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
  overtimeStatus: string;
};

export function summarize(
  month: string,
  today: string,
  hiredOn: string,
  isActive: boolean,
  schedule: ShiftDay[],
  records: Rec[], leaveDates: string[] = [],
) {
  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const attended = new Set([...records.map((r) => r.shiftDate), ...leaveDates]);

  let absentDays = 0;
  for (let d = 1; isActive && d <= lastDay; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    if (date >= today || date < hiredOn || attended.has(date)) continue;
    const dow = new Date(date + 'T12:00:00Z').getUTCDay();
    if (schedule.some((s) => s.dayOfWeek === dow)) absentDays++;
  }

  const sum = (list: Rec[], key: 'lateMinutes' | 'earlyLeaveMinutes' | 'overtimeMinutes') =>
    list.reduce((total, r) => total + r[key], 0);
  const overtime = (status: string) =>
    sum(records.filter((r) => r.overtimeStatus === status), 'overtimeMinutes');

  return {
    presentDays: records.length,
    absentDays,
    lateMinutes: sum(records, 'lateMinutes'),
    earlyLeaveMinutes: sum(records, 'earlyLeaveMinutes'),
    approvedOvertime: overtime('approved'),
    pendingOvertime: overtime('pending'),
    rejectedOvertime: overtime('rejected'),
  };
}

