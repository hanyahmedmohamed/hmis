// بيخلي "إذن إضافة خارجي" هو مكان إضافة الرصيد. شغّله من فولدر المشروع:  node apply-voucher-only.cjs
const fs = require('fs');
const files = {};
const eol = {};
function load(path) {
  if (!(path in files)) {
    const raw = fs.readFileSync(path, 'utf8');
    eol[path] = raw.includes('\r\n') ? '\r\n' : '\n';
    files[path] = raw.replace(/\r\n/g, '\n');
  }
  return files[path];
}
const fail = (path, what) => { throw new Error(`مش لاقي المكان المطلوب في ${path}:\n${what}`); };
function edit(path, find, replace) {
  if (load(path).split(find).length !== 2) fail(path, find);
  files[path] = files[path].replace(find, () => replace);
}
// بيبدّل من أول start لحد قبل end (أو شامل end)
function cut(path, start, end, replace, includeEnd = false) {
  const t = load(path);
  const a = t.indexOf(start);
  const b = a < 0 ? -1 : t.indexOf(end, a);
  if (b < 0) fail(path, start);
  files[path] = t.slice(0, a) + replace + t.slice(includeEnd ? b + end.length : b);
}

const ITEMS = 'web/src/pages/Items.tsx';
const PHARM = 'web/src/pages/Pharmacy.tsx';
const STOP = `if (true as boolean) throw new BadRequestException('إضافة الرصيد من شاشة إذن الإضافة الخارجي بس');`;

// الشاشات: نشيل فورم الإضافة ونحط لينك
cut(ITEMS, '      <h3>إضافة رصيد لمخزن</h3>', '      <h3>كل الأصناف</h3>',
  '      <p><Link to="/goods-voucher">إضافة رصيد للمخزن (إذن إضافة خارجي)</Link></p>\n\n');
edit(ITEMS, 'interface Store { id: string; name: string }\n', '');
cut(ITEMS, '  const [stores, setStores]', '\n', '', true);
cut(ITEMS, "    api.get('/stores')", '\n', '', true);
cut(ITEMS, '  const active = items', '\n', '', true);

cut(PHARM, '              <form onSubmit={addBatch}', '</form>\n',
  `              <Link to="/goods-voucher">استلام أدوية (إذن إضافة خارجي)</Link>\n`, true);
cut(PHARM, '  function addBatch(', '  function addRx(', '');
cut(PHARM, '  const [batchDrug, setBatchDrug]', '  const [rxPatient', '');

// السيرفر: نقفل طرق الإضافة التانية
function block(path, signature) {
  const t = load(path);
  const a = t.indexOf(signature);
  const b = a < 0 ? -1 : t.indexOf('{\n', a + signature.length);
  if (b < 0) fail(path, signature);
  files[path] = t.slice(0, b + 2) + `    ${STOP}\n` + t.slice(b + 2);
}
block('api/src/inventory/items.controller.ts', 'async addStock(@Body() d: AddStockDto, @Req() req: U)');
block('api/src/pharmacy/pharmacy.service.ts', 'async addBatch(dto: AddBatchDto, by: string)');
edit('api/src/inventory/inventory.module.ts', `if (isIn && !d.supplierId)`, `if (isIn) ${STOP}\n    if (isIn && !d.supplierId)`);

// الكتابة بس بعد ما كل التعديلات تنجح
for (const [p, text] of Object.entries(files)) {
  fs.copyFileSync(p, p + '.bak-voucher');
  fs.writeFileSync(p, text.replace(/\n/g, eol[p]));
  console.log('OK', p);
}
console.log('تم. اقفل الـ api والـ web وشغلهم تاني');
