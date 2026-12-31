interface Line { department: string; code: string | null; name: string; date: string; qty: number; unitPrice: string; paid: boolean; companyCents?: number }
export interface Statement {
  inpatient?: boolean; dischargedAt?: string | null;
  fullName: string; mrn: string; gender: string; age: number; type: string; admittedAt: string;
  companyName: string | null; isCash: boolean; listName: string | null; doctorName: string | null; accountant: string | null;
  lines: Line[]; numbers: string[]; invoicePaid: number; encounterNo: string; billClosedAt: string | null;
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (cents: number) => (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (d: Date | string) => new Date(d).toLocaleDateString('en-GB');
const time = (d: Date | string) => new Date(d).toLocaleTimeString('en-US');
const cents = (l: Line) => l.qty * Math.round(Number(l.unitPrice) * 100);
const sum = (list: Line[]) => list.reduce((s, l) => s + cents(l), 0);
const cells = (list: unknown[], tag = 'td') => list.map((v) => `<${tag}>${esc(v)}</${tag}>`).join('');

export function printStatement(win: Window, s: Statement, detailed: boolean) {
  const groups = new Map<string, Line[]>();
  for (const l of s.lines) {
    const name = l.department;
    groups.set(name, [...(groups.get(name) ?? []), l]);
  }
  // نصيب الشركة جاي من السيرفر لكل سطر، والباقي على المريض
  const company = (list: Line[]) => list.reduce((n, l) => n + (l.companyCents ?? (s.isCash ? 0 : cents(l))), 0);
  const amounts = (list: Line[]) => [sum(list), 0, sum(list) - company(list), company(list)].map(money);
  const total = sum(s.lines);
  const companyPart = company(s.lines);
  const patientPart = total - companyPart;
  const paid = sum(s.lines.filter((l) => l.paid)) + Math.round(s.invoicePaid * 100);
  const last = s.lines.reduce((d, l) => (new Date(l.date) > new Date(d) ? l.date : d), s.admittedAt);
  const gender = /^m/i.test(s.gender) ? 'Male' : 'Female';

  const info: [string, string, string, string][] = [
    ['Visit Number:', `${s.inpatient ? 'IP' : 'OP'}-${s.encounterNo}`, 'Invoice Status:', s.billClosedAt ? 'Closed' : 'Open'],
    ['Case Type:', s.type, 'Company Name:', s.companyName ?? ''],
    ['Patient Name:', s.fullName, 'Age:', `${s.age} Year(s)`],
    ['Medical Number:', s.mrn, 'Financial Category:', s.listName ?? ''],
    ['Sex:', gender, 'Invoice Number:', s.numbers.join(', ')],
    ['Doctor Name:', s.doctorName ?? '', 'Payment Type:', s.isCash ? 'Cash' : 'Credit'],
    ['Admission Date:', `${day(s.admittedAt)}  ${time(s.admittedAt)}`, 'Discharge Date:',
      s.inpatient ? (s.dischargedAt ? `${day(s.dischargedAt)}  ${time(s.dischargedAt)}` : '') : `${day(last)}  ${time(last)}`],
  ];

  const body = detailed
    ? `<thead><tr>${cells(['Code', 'Service Name', 'Service Date', 'QTY', 'Unit Price', 'Total', 'Dis.', 'PT. Part', 'Co.Part'], 'th')}</tr></thead><tbody>${[...groups]
        .map(([name, list]) =>
          list.map((l) => `<tr>${cells([l.code, l.name, `${day(l.date)} ${time(l.date)}`, l.qty.toFixed(2), money(Math.round(Number(l.unitPrice) * 100)), ...amounts([l])])}</tr>`).join('') +
          `<tr class="dep"><td>Dep.Total</td><td colspan="2">${esc(name)}</td>${cells([list.reduce((n, l) => n + l.qty, 0).toFixed(2), '', ...amounts(list)])}</tr>`)
        .join('')}</tbody>`
    : `<thead><tr>${cells(['Dep Id', 'Department Name', 'Total', 'Discount', 'PT. Deductible', 'Company Amount'], 'th')}</tr></thead><tbody>${[...groups]
        .map(([name, list], i) => `<tr>${cells([i + 1, name, ...amounts(list)])}</tr>`)
        .join('')}</tbody>`;

  const title = `${s.inpatient ? 'Inpatient' : 'Outpatient'} Invoice ${detailed ? 'Details' : 'Summary'}`;
  win.document.write(`<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><title>${title} - ${esc(s.mrn)}</title>
<style>
@page{size:A4;margin:8mm}
body{font-family:'DejaVu Sans',Verdana,sans-serif;font-size:11px;margin:0;color:#000;-webkit-print-color-adjust:exact;print-color-adjust:exact}
header{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;margin-bottom:12px}
header img{width:150px}h1{font:20px Arial,sans-serif;border:2px solid #000;padding:6px 16px;margin:0}
.now{justify-self:end;align-self:start;border:1px solid #999;padding:2px 16px}
table{width:100%;border-collapse:collapse;margin-bottom:8px}
td,th{border:1px solid #555;padding:5px 4px;text-align:center}th,.info td:nth-child(odd){background:#c5dffc;font-weight:bold}
.info td:nth-child(odd){text-align:left;width:17%}
tr{break-inside:avoid}.dep td{font-size:12px}.dep td:first-child{background:#ccc}
.totals{width:auto}.totals td{border:0;border-bottom:1px solid #555;text-align:left;font-weight:bold;min-width:100px}
</style></head><body>
<header><img src="${location.origin}/hospital-logo.png" alt=""><h1>${title}</h1><div class="now">${day(new Date())} ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div></header>
<table class="info">${info.map((r) => `<tr>${cells(r)}</tr>`).join('')}</table>
<table>${body}</table>
<table class="totals">
<tr><td>General Total</td><td>${money(total)}</td></tr>
<tr><td>Discount</td><td>${money(0)}</td></tr>
<tr><td>Patient Payment</td><td>${money(paid)}</td></tr>
<tr><td>Company Amount Due</td><td>${money(companyPart)}</td></tr>
<tr><td>Patient Amount Due</td><td>${money(Math.max(0, patientPart - paid))}</td></tr>
</table>
<p style="text-align:center"><b><u>Accountant</u></b><br>${esc(s.accountant)}</p>
</body></html>`);
  win.document.close();
  const logo = win.document.querySelector('img')!;
  const go = () => { win.focus(); win.print(); };
  if (logo.complete) go(); else logo.onload = logo.onerror = go;
}
