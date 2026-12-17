export function computePay(
  base: number,
  r: { absentDays: number; lateMinutes: number; earlyLeaveMinutes: number; approvedOvertime: number },
) {
  const day = base / 30;
  const minute = day / 8 / 60;
  const round = (n: number) => Math.round(n * 100) / 100;
  const absence = round(day * r.absentDays);
  const lateness = round(minute * (r.lateMinutes + r.earlyLeaveMinutes));
  const overtime = round(minute * r.approvedOvertime * 1.35);
  const net = round(Math.max(0, base - absence - lateness + overtime));
  return { base, absence, lateness, overtime, net };
}
