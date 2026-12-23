import { useState } from 'react';
import * as XLSX from 'xlsx';
import { api } from '../api';

const pad = (n: number | string) => String(n).padStart(2, '0');

// بيقبل: تاريخ Excel، أو 2026-12-22 08:05، أو 22/12/2026 08:05 م
function toLocal(v: unknown): string | null {
  if (v instanceof Date) {
    const d = new Date(v.getTime() + 30_000);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  const m = String(v ?? '').trim()
    .match(/^(\d{1,4})[-/](\d{1,2})[-/](\d{1,4})[ T]+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM|ص|م)?/i);
  if (!m) return null;
  const [, a, mo, c, h, min, ap] = m;
  const [y, d] = a.length === 4 ? [a, c] : [c, a];
  let hour = Number(h);
  if (ap) hour = (hour % 12) + (/pm|م/i.test(ap) ? 12 : 0);
  return `${y}-${pad(mo)}-${pad(d)} ${pad(hour)}:${min}`;
}

export default function AttendanceImport({ onDone }: { onDone?: () => void }) {
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    setBusy(true);
    setMsg('جارى القراءة...');
    try {
      const isCsv = /\.(csv|txt)$/i.test(file.name);
      const wb = isCsv
        ? XLSX.read(await file.text(), { type: 'string', raw: true })
        : XLSX.read(await file.arrayBuffer(), { cellDates: true });
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]]);
      const keys = Object.keys(rows[0] ?? {});
      const find = (re: RegExp) => keys.find((k) => re.test(k.trim()));
      const codeKey = find(/^(code|ac-?no\.?|user ?id|emp.*(id|no|code)|id|الكود|كود.*|رقم الموظف)$/i);
      const atKey = find(/^(date ?\/? ?time|datetime|punch ?time|time|التاريخ و ?الوقت|وقت البصمة)$/i);
      if (!codeKey || !atKey) throw new Error('لازم عمود "الكود" وعمود "التاريخ والوقت" فى أول شيت');
      const punches: { code: string; at: string }[] = [];
      let bad = 0;
      for (const r of rows) {
        const at = toLocal(r[atKey]);
        if (at && r[codeKey] != null) punches.push({ code: String(r[codeKey]).trim(), at });
        else bad++;
      }
      // ترتيب بالموظف ثم الوقت، والدفعة الواحدة صغيرة عشان حد حجم الطلب
      punches.sort((a, b) => a.code.localeCompare(b.code) || a.at.localeCompare(b.at));
      const total = { created: 0, updated: 0, skipped: 0, noShift: 0 };
      const unknown = new Set<string>();
      for (let i = 0; i < punches.length; i += 800) {
        const { data } = await api.post('/attendance-import', { punches: punches.slice(i, i + 800) });
        total.created += data.created;
        total.updated += data.updated;
        total.skipped += data.skipped;
        total.noShift += data.noShift;
        data.unknown.forEach((c: string) => unknown.add(c));
      }
      setMsg(`جديد: ${total.created} — تحديث: ${total.updated} — بدون تغيير: ${total.skipped} — ` +
        `بصمات بدون وردية: ${total.noShift} — سطور غير مقروءة: ${bad}` +
        (unknown.size ? ` — أكواد مش موجودة: ${[...unknown].join('، ')}` : ''));
      onDone?.();
    } catch (e: any) {
      setMsg(e.response?.data?.message?.toString() ?? e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ margin: '12px 0' }}>
      <label>
        رفع شيت البصمة (Excel / CSV):{' '}
        <input type="file" accept=".xlsx,.xls,.csv,.txt" disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) upload(f);
          }} />
      </label>
      {msg && <p>{msg}</p>}
    </div>
  );
}
