export interface ShiftDef {
  startTime: string; // HH:MM[:SS]
  endTime: string;
  graceMinutes: number;
}

const TZ = 'Africa/Cairo';
const toMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

export function cairoMinutesOfDay(d: Date) {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0);
  return g('hour') * 60 + g('minute');
}

// يرجّع تاريخ القاهرة YYYY-MM-DD ويوم الأسبوع (0=أحد)
export function cairoDate(d: Date) {
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(d);
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { date: iso, dayOfWeek: map[wd] };
}

export const crossesMidnight = (s: ShiftDef) => toMin(s.endTime) < toMin(s.startTime);

export const shiftLengthMinutes = (s: ShiftDef) =>
  crossesMidnight(s)
    ? 1440 - toMin(s.startTime) + toMin(s.endTime)
    : toMin(s.endTime) - toMin(s.startTime);

// دقائق من بداية يوم الوردية (تاريخ البداية)
export function minutesSinceShiftDay(t: Date, shiftDate: string) {
  const { date } = cairoDate(t);
  const dayDiff = Math.round(
    (Date.parse(date + 'T00:00:00Z') - Date.parse(shiftDate + 'T00:00:00Z')) / 86_400_000,
  );
  return dayDiff * 1440 + cairoMinutesOfDay(t);
}

export interface Calc {
  lateMinutes: number;
  earlyLeaveMinutes: number;
  overtimeMinutes: number;
}

// shiftDate = تاريخ بداية الوردية (بتوقيت القاهرة)
export function computeAttendance(
  shift: ShiftDef,
  shiftDate: string,
  checkIn: Date,
  checkOut: Date | null,
  overtimeEnabled: boolean,
  overtimeAfterMinutes = 60,
): Calc {
  const start = toMin(shift.startTime);
  const end = start + shiftLengthMinutes(shift);

  const inM = minutesSinceShiftDay(checkIn, shiftDate);
  const late = Math.max(0, inM - start - shift.graceMinutes);

  let early = 0;
  let overtime = 0;
  if (checkOut) {
    const outM = minutesSinceShiftDay(checkOut, shiftDate);
    early = Math.max(0, end - outM);
    if (overtimeEnabled) {
      overtime = Math.max(0, outM - end - overtimeAfterMinutes);
    }
  }
  return { lateMinutes: late, earlyLeaveMinutes: early, overtimeMinutes: overtime };
}