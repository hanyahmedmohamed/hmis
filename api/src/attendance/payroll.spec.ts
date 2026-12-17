import { computePay } from './payroll';

describe('payroll', () => {
  it('deducts absence and lateness and adds overtime', () => {
    const p = computePay(7200, { absentDays: 1, lateMinutes: 30, earlyLeaveMinutes: 30, approvedOvertime: 60 });
    expect(p).toEqual({ base: 7200, absence: 240, lateness: 30, overtime: 40.5, net: 6970.5 });
  });
});
