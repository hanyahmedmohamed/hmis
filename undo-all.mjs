// من فولدر المشروع:  node undo-all.mjs
import fs from 'node:fs';
import path from 'node:path';

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
// الأحدث الأول، والأقدم بيتكتب في الآخر فيرجع الأصل
const backups = fs.readdirSync('.').filter((n) => /^backup-(all|links)-\d+$/.test(n)).sort((a, b) => b.split('-')[2] - a.split('-')[2]);
if (!backups.length) { console.error('مفيش فولدرات backup-all أو backup-links هنا'); process.exit(1); }

// نحتفظ بالوضع الحالي قبل ما نرجّع
const keep = `before-undo-${Date.now()}`;
const save = (f) => {
  const to = path.join(keep, f);
  if (!fs.existsSync(f) || fs.existsSync(to)) return;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(f, to);
};
for (const b of backups) {
  for (const src of walk(b)) {
    const f = path.relative(b, src);
    save(f);
    fs.copyFileSync(src, f);
    console.log('رجع:', f);
  }
}
// الملفات الجديدة اللي ضافها apply-all
if (backups.some((b) => b.startsWith('backup-all'))) {
  for (const f of ['api/src/billing/encounter.ts', 'api/src/billing/insurer.ts', 'api/src/radiology/modality.ts', 'api/src/wards/dto/money.dto.ts', 'api/src/migrations/1801872000000-AddAdmissionInvoice.ts']) {
    if (!fs.existsSync(f)) continue;
    save(f);
    fs.rmSync(f);
    console.log('اتشال:', f);
  }
}
console.log(`تم. الوضع اللي قبل الاسترجاع محفوظ في ${keep}`);
