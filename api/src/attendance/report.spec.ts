import { summarize } from './report';

describe('monthly report', () => {
  const rec = (shiftDate: string, overtimeStatus: string) => ({
    shiftDate, overtimeStatus, lateMinutes: 5, earlyLeaveMinutes: 0, overtimeMinutes: 10,
  });

  it('separates overtime and counts past absences only', () => {
    // Sundays in December 2026: 6, 13, 20, 27
    const r = summarize('2026-12', '2026-12-27', '2026-12-01', true, [{ dayOfWeek: 0 }], [
      rec('2026-12-06', 'approved'),
      rec('2026-12-07', 'pending'),
      rec('2026-12-08', 'rejected'),
    ]);
    expect(r).toMatchObject({
      presentDays: 3, absentDays: 2, lateMinutes: 15,
      approvedOvertime: 10, pendingOvertime: 10, rejectedOvertime: 10,
    });
  });
});
