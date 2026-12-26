// نصيب الشركة لكل سطر في الفاتورة المطبوعة: من الفواتير الصادرة، زائد معاينة اللي لسه منزلش
export interface PrintInvoice { total: string; insurerShare: string; companyByLine: Record<string, number> | null }

export const lineKey = (l: object, i: number) => ('id' in l && l.id ? String(l.id) : `#${i}`);

export const byLine = (lines: object[], company: number[]) => Object.fromEntries(lines.map((l, i) => [lineKey(l, i), company[i]]));

export function printShares<T extends { qty: number; unitPrice?: string | number; id?: string | null }>(
  lines: T[], invoices: PrintInvoice[], live: Record<string, number> = {},
) {
  // الفواتير القديمة مفيهاش تفصيل، فبنوزّع نصيب الجهة بنسبته من الإجمالي
  const old = invoices.filter((i) => !i.companyByLine);
  const oldTotal = old.reduce((s, i) => s + Number(i.total), 0);
  const ratio = oldTotal ? old.reduce((s, i) => s + Number(i.insurerShare), 0) / oldTotal : 0;
  return lines.map((l, i) => {
    const key = lineKey(l, i);
    const found = [...invoices.map((x) => x.companyByLine?.[key]), live[key]].filter((v): v is number => v !== undefined);
    const company = found.length ? found.reduce((a, b) => a + b, 0) : Math.round(l.qty * Number(l.unitPrice ?? 0) * 100 * ratio);
    return { ...l, companyCents: company };
  });
}
