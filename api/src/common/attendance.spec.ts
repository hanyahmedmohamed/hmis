import { computeAttendance } from './attendance';

const day = { startTime: '08:00', endTime: '16:00', graceMinutes: 10 };
const night = { startTime: '22:00', endTime: '06:00', graceMinutes: 10 };
// القاهرة UTC+2 في الشتاء: 08:00 محلي = 06:00Z
const z = (s: string) => new Date(s);

describe('day shift', () => {
  it('on time within grace', () => {
    const r = computeAttendance(day, '2027-01-10', z('2027-01-10T06:08:00Z'), z('2027-01-10T14:00:00Z'), true);
    expect(r).toEqual({ lateMinutes: 0, earlyLeaveMinutes: 0, overtimeMinutes: 0 });
  });
  it('late counts only beyond grace', () => {
    const r = computeAttendance(day, '2027-01-10', z('2027-01-10T06:25:00Z'), z('2027-01-10T14:00:00Z'), true);
    expect(r.lateMinutes).toBe(15);
  });
  it('early leave', () => {
    const r = computeAttendance(day, '2027-01-10', z('2027-01-10T06:00:00Z'), z('2027-01-10T13:30:00Z'), true);
    expect(r.earlyLeaveMinutes).toBe(30);
  });
  it('overtime starts after 60 minutes', () => {
    const r = computeAttendance(day, '2027-01-10', z('2027-01-10T06:00:00Z'), z('2027-01-10T15:20:00Z'), true);
    expect(r.overtimeMinutes).toBe(20);
  });
  it('no overtime inside the first hour', () => {
    const r = computeAttendance(day, '2027-01-10', z('2027-01-10T06:00:00Z'), z('2027-01-10T14:50:00Z'), true);
    expect(r.overtimeMinutes).toBe(0);
  });
  it('overtime disabled for employee', () => {
    const r = computeAttendance(day, '2027-01-10', z('2027-01-10T06:00:00Z'), z('2027-01-10T16:00:00Z'), false);
    expect(r.overtimeMinutes).toBe(0);
  });
});

describe('night shift crossing midnight', () => {
  // 22:00 محلي = 20:00Z، النهاية 06:00 محلي اليوم التالي = 04:00Z
  it('normal night shift has no late/early/overtime', () => {
    const r = computeAttendance(night, '2027-01-10', z('2027-01-10T20:05:00Z'), z('2027-01-11T04:00:00Z'), true);
    expect(r).toEqual({ lateMinutes: 0, earlyLeaveMinutes: 0, overtimeMinutes: 0 });
  });
  it('late on a night shift', () => {
    const r = computeAttendance(night, '2027-01-10', z('2027-01-10T20:30:00Z'), z('2027-01-11T04:00:00Z'), true);
    expect(r.lateMinutes).toBe(20);
  });
  it('overtime next morning', () => {
    const r = computeAttendance(night, '2027-01-10', z('2027-01-10T20:00:00Z'), z('2027-01-11T05:30:00Z'), true);
    expect(r.overtimeMinutes).toBe(30);
  });
  it('early leave at 05:00', () => {
    const r = computeAttendance(night, '2027-01-10', z('2027-01-10T20:00:00Z'), z('2027-01-11T03:00:00Z'), true);
    expect(r.earlyLeaveMinutes).toBe(60);
  });
});