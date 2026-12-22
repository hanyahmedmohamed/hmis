// يطبّق الشكل الجديد على شاشات HMIS. شغّله من فولدر المشروع الرئيسي:  node restyle.mjs
// - بياخد نسخة احتياطية في web/src.bak-restyle أول مرة
// - آمن لو اتشغّل أكتر من مرة (الشاشات اللي اتحوّلت بيتخطاها)
import fs from 'node:fs';
import path from 'node:path';

const CSS = String.raw`/* HMIS — الستايل العام للتطبيق (بديل قالب Vite القديم).
   - شاشة بشريط علوي أزرق + خلفية رمادية فاتحة + كروت بيضا
   - بيظبط العناصر الخام (input / select / button / table / details) فمعظم الشاشات بتتحسّن لوحدها
   - الكلاسات .page و .page-top للشاشات اللي اتحوّلت للشكل الجديد */

:root {
  --bg: #f1f5f9;
  --surface: #fff;
  --ink: #0f172a;
  --soft: #475569;
  --muted: #64748b;
  --line: #e2e8f0;
  --line-2: #cbd5e1;
  --row: #eef2f7;
  --primary: #2563eb;
  --primary-dark: #1d4ed8;
  --tint: #eff6ff;
  --danger: #b91c1c;
  --gutter: max(24px, calc((100vw - 1352px) / 2));
  color-scheme: light;
}
@media (max-width: 640px) {
  :root { --gutter: 14px; }
}

html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--ink);
  font: 15px/1.55 'Segoe UI', Tahoma, system-ui, 'Noto Sans Arabic', sans-serif;
  letter-spacing: 0; /* أي letter-spacing موجب بيفصل الحروف العربية عن بعض */
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
}
#root { min-height: 100svh; }

/* ---------- نصوص ---------- */
h1, h2, h3, h4 { font-weight: 600; line-height: 1.3; letter-spacing: 0; color: var(--ink); }
h1 { font-size: 20px; margin: 0; }
h2 { font-size: 20px; margin: 0 0 8px; }
h3 { font-size: 16px; margin: 18px 0 8px; }
h4 { font-size: 15px; margin: 0 0 8px; }
p { margin: 0; }
p:empty { display: none; }
a { color: var(--primary); text-decoration: none; }
a:hover { text-decoration: underline; }
a:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: 3px; }
main { max-width: 1400px; margin-inline: auto; box-sizing: border-box; }

/* ---------- الحقول ---------- */
input:not([type='checkbox']):not([type='radio']):not([type='range']):not([type='file']):not([type='color']),
select,
textarea {
  box-sizing: border-box;
  min-height: 36px;
  max-width: 100%;
  padding: 0 10px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font: inherit;
  letter-spacing: 0;
}
textarea { padding: 8px 10px; resize: vertical; }
input::placeholder, textarea::placeholder { color: #94a3b8; }
input:focus-visible, select:focus-visible, textarea:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 0;
  border-color: var(--primary);
}
input:disabled, select:disabled, textarea:disabled { background: var(--bg); color: #94a3b8; }
input[type='checkbox'], input[type='radio'] { accent-color: var(--primary); width: 16px; height: 16px; vertical-align: middle; }

/* ---------- الأزرار ---------- */
button {
  box-sizing: border-box;
  min-height: 36px;
  padding: 0 14px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: #fff;
  color: var(--ink);
  font: inherit;
  letter-spacing: 0;
  cursor: pointer;
}
button:hover { background: var(--bg); }
button:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
button:disabled { opacity: 0.55; cursor: not-allowed; }
/* زرار الحفظ جوه الفورم = الإجراء الأساسي */
form button:not([type='button']):not([type='reset']) {
  background: var(--primary);
  border-color: var(--primary);
  color: #fff;
}
form button:not([type='button']):not([type='reset']):hover { background: var(--primary-dark); border-color: var(--primary-dark); }

/* ---------- الشريط العلوي (الشاشات القديمة اللي عندها <header> بستايل inline) ---------- */
header { align-items: center; gap: 8px 16px; flex-wrap: wrap; }
header strong { font-size: 17px; font-weight: 600; }
header a { color: #fff; padding: 4px 12px; border-radius: 6px; }
header a:hover { background: rgba(255, 255, 255, 0.16); text-decoration: none; }
header a:focus-visible { outline-color: #fff; }
header button { background: rgba(255, 255, 255, 0.14); border-color: rgba(255, 255, 255, 0.4); color: #fff; }
header button:hover { background: rgba(255, 255, 255, 0.24); }

/* ---------- الجداول ---------- */
table { width: 100%; border-collapse: collapse; background: #fff; }
th {
  text-align: start;
  font-size: 13px;
  font-weight: 600;
  color: var(--soft);
  background: #f8fafc;
  padding: 9px 12px;
  border-bottom: 1px solid var(--line);
}
td { padding: 9px 12px; border-bottom: 1px solid var(--row); vertical-align: middle; }
tbody tr:last-child td { border-bottom: 0; }
tbody tr:hover td { background: #f8fafc; }

details { background: #fff; border: 1px solid var(--line); border-radius: 10px; padding: 12px 16px; }
summary { cursor: pointer; font-weight: 600; }
details[open] > summary { margin-bottom: 10px; }
hr { border: 0; border-top: 1px solid var(--line); margin: 16px 0; }

/* ---------- شكل الشاشة الجديد (.page) ---------- */
.page { min-height: 100vh; padding: 0 var(--gutter) 48px; }
.page > * + * { margin-top: 14px; }

.page > .page-top {
  margin: 0 calc(-1 * var(--gutter));
  padding: 14px var(--gutter);
  background: var(--primary);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  flex-wrap: wrap;
}
.page > .page-top + * { margin-top: 20px !important; }
.page-top h1 { color: #fff; font-size: 18px; }
.page-top nav { display: flex; flex-wrap: wrap; gap: 4px; }

.page > h3 { margin-top: 26px; margin-bottom: 0; }
.page > h3 + * { margin-top: 8px; }

/* الفورم اللي حقوله جنب بعض بيتحوّل لكارت بحقول بتلف على أكتر من سطر */
.page > form {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 14px 16px;
}
.page > form > div,
.page > form > h3,
.page > form > h4,
.page > form > p,
.page > form > table { flex: 1 1 100%; margin: 0; }

.page > table { border: 1px solid var(--line); }
.page > p:not(:empty)[style*='rgb(37, 99, 235)'],
.page > p:not(:empty)[style*='#2563eb'] {
  background: var(--tint);
  border: 1px solid #bfdbfe;
  border-radius: 8px;
  padding: 9px 14px;
}

/* حقول الفورم بتتقسم بالتساوي على السطر بدل ما كل واحد بعرض مختلف */
.page > form > input:not([type='checkbox']):not([type='radio']):not([type='file']),
.page > form > select { flex: 1 1 150px; min-width: 120px; }
/* سطور جوه الفورم (صنف + كمية + دفعة...) */
.page > form > div { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.page > form > div > input:not([type='checkbox']):not([type='radio']):not([type='file']),
.page > form > div > select { flex: 1 1 130px; min-width: 100px; }

/* قوايم الروابط (زي قايمة المخازن) بتبقى كروت زي الشاشة الرئيسية */
.page section > ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 12px;
  line-height: 1.55 !important;
  font-size: 15px !important;
}
.page section > ul > li > a {
  display: block;
  background: #fff;
  padding: 18px 16px;
  border-radius: 12px;
  font-weight: 600;
  text-align: center;
  min-height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  box-sizing: border-box;
}
.page section > ul > li > a:hover { text-decoration: none; box-shadow: 0 0 0 2px var(--primary) inset; }

/* عناوين الحقول */
label { font-size: 14px; color: var(--soft); }
label + input:not([type='checkbox']):not([type='radio']), label + select, label + textarea { margin: 4px 0 10px; }

/* كروت الشاشة الرئيسية: النص في النص مهما كان طوله */
main > section > div > a { display: flex; align-items: center; justify-content: center; min-height: 64px; box-sizing: border-box; }

/* رسالة الخطأ الحمرا في أول الشاشة */
.page > p:not(:empty)[style*='rgb(220, 38, 38)'],
.page > p:not(:empty)[style*='#dc2626'] {
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #991b1b !important;
  border-radius: 8px;
  padding: 9px 14px;
}
`;

const src = path.resolve(process.argv[2] || 'web/src');
const pagesDir = path.join(src, 'pages');
if (!fs.existsSync(pagesDir)) { console.error('مش لاقي', pagesDir, '— شغّل السكريبت من فولدر المشروع الرئيسي'); process.exit(1); }

const bak = src + '.bak-restyle';
if (!fs.existsSync(bak)) { fs.cpSync(src, bak, { recursive: true }); console.log('نسخة احتياطية:', bak); }

// 1) الستايل العام
fs.writeFileSync(path.join(src, 'index.css'), CSS);
console.log('تم تحديث index.css');

// 2) الشاشات
const FONT = /fontFamily: 'sans-serif',?\s*/g;
const PLAIN = /(<div dir=(?:"rtl"|\{dir\(\)\}) style=\{\{ padding: 24 \}\}>)\s*<Link to="([^"]+)">([^<]+)<\/Link>\s*<h2>([\s\S]*?)<\/h2>/;
const FAMILY = /<div dir=("rtl"|\{dir\(\)\}) style=\{\{ minHeight: '100vh', background: '#f1f5f9', color: '#0f172a', padding: 24, display: 'grid', gap: 20, alignContent: 'start' \}\}>\s*<div>((?:<Link[^>]*>[^<]*<\/Link>(?: \| )?)+)<\/div>(?:\s*<h2 style=\{\{ margin: 0 \}\}>([\s\S]*?)<\/h2>)?/;
const TITLES = { 'Insurance.tsx': 'التأمين' }; // شاشات ملهاش h2

const report = { converted: [], fontOnly: [], skipped: [] };
for (const f of fs.readdirSync(pagesDir).filter((n) => n.endsWith('.tsx')).sort()) {
  if (f.includes('(1)')) { report.skipped.push(f + ' (نسخة مكررة)'); continue; }
  const file = path.join(pagesDir, f);
  const raw = fs.readFileSync(file, 'utf8');
  const crlf = raw.includes('\r\n');
  let s = raw.replace(/\r\n/g, '\n');
  const before = s;

  s = s.replace(FONT, '');

  let kind = '';
  s = s.replace(PLAIN, (_, open, to, label, title) => {
    kind = 'plain';
    const root = open.includes('{dir()}') ? '<div className="page" dir={dir()}>' : '<div className="page" dir="rtl">';
    return `${root}\n      <header className="page-top">\n        <h1>${title}</h1>\n        <Link to="${to}">${label}</Link>\n      </header>`;
  });
  s = s.replace(FAMILY, (all, d, links, title) => {
    title = title ?? TITLES[f];
    if (!title) return all;
    kind = 'family';
    const items = links.split(' | ').map((l) => `          ${l.trim()}`).join('\n');
    return `<div className="page" dir=${d}>\n      <header className="page-top">\n        <h1>${title}</h1>\n        <nav>\n${items}\n        </nav>\n      </header>`;
  });

  if (s === before) { report.skipped.push(f); continue; }
  fs.writeFileSync(file, crlf ? s.replace(/\n/g, '\r\n') : s);
  (kind ? report.converted : report.fontOnly).push(f + (kind ? ` (${kind})` : ''));
}
console.log('\nاتحوّلت للشكل الجديد (' + report.converted.length + '):\n  ' + report.converted.join('\n  '));
console.log('\nالخط بس (' + report.fontOnly.length + '):\n  ' + report.fontOnly.join('\n  '));
console.log('\nما اتغيّرتش (' + report.skipped.length + '):\n  ' + report.skipped.join('\n  '));
