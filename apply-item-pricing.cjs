// شغّله من فولدر المشروع:  node apply-item-pricing.cjs
const fs = require('fs');
const files = {};
const eol = {};
function edit(path, find, replace) {
  if (!(path in files)) {
    const raw = fs.readFileSync(path, 'utf8');
    eol[path] = raw.includes('\r\n') ? '\r\n' : '\n';
    files[path] = raw.replace(/\r\n/g, '\n');
  }
  if (files[path].split(find).length !== 2) throw new Error(`مش لاقي المكان المطلوب في ${path}:\n${find}`);
  files[path] = files[path].replace(find, () => replace);
}
const STOCK = 'api/src/inventory/stock.service.ts';
const ITEMS = 'api/src/inventory/items.controller.ts';
const CONS = 'api/src/inventory/consignments.controller.ts';
const INV = 'api/src/inventory/inventory.module.ts';
const PHARM = 'api/src/pharmacy/pharmacy.service.ts';
const PAGE = 'web/src/pages/Items.tsx';

// المستلزم الأمانة كمان يتسعّر من الشرائح
edit(STOCK, `if (isReceipt && l.unitCost! > 0) {`, `if ((isReceipt || l.type === 'consign_in') && l.unitCost! > 0) {`);
// فحص واحد بتستخدمه كل شاشات الإضافة
edit(STOCK, `  private async shortage(`, `  // مفيش صنف يدخل المخزن من غير سعر بيع (الخطأ بيلغي الإضافة كلها)
  async assertPriced(m: EntityManager, itemId: string) {
    const [i] = await m.query('SELECT "name", "salePrice", ("drugId" IS NOT NULL OR COALESCE("itemType", \\'\\') = \\'drug\\') AS "isDrug" FROM "inv_items" WHERE "id" = $1', [itemId]);
    if (!i || Number(i.salePrice) > 0) return;
    throw new BadRequestException(i.isDrug
      ? \`الدوا "\${i.name}" ملوش سعر بيع، اكتب سعر البيع الأول\`
      : \`المستلزم "\${i.name}" متسعّرش، اتأكد من التكلفة وشرائح التسعير\`);
  }

  private async shortage(`);

// إضافة رصيد: خانة سعر البيع للأدوية
edit(ITEMS, `  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitCost: number;
  @IsOptional() @IsString() batchNumber?: string;`, `  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) unitCost: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) salePrice?: number;
  @IsOptional() @IsString() batchNumber?: string;`);
edit(ITEMS, `        batchNumber: d.batchNumber, expiryDate: d.expiryDate ?? null, note: 'إضافة يدوية', byUser: req.user.email,
      });
`, `        batchNumber: d.batchNumber, expiryDate: d.expiryDate ?? null, note: 'إضافة يدوية', byUser: req.user.email,
      });
      // سعر البيع اليدوي للأدوية بس، المستلزم من الشرائح
      if (d.salePrice) {
        await m.query(\`UPDATE "inv_items" SET "salePrice" = $2 WHERE "id" = $1 AND ("drugId" IS NOT NULL OR "itemType" = 'drug')\`, [d.itemId, d.salePrice]);
        await m.query('UPDATE "drugs" SET "salePrice" = $2 WHERE "id" = (SELECT "drugId" FROM "inv_items" WHERE "id" = $1)', [d.itemId, d.salePrice]);
      }
      await this.stock.assertPriced(m, d.itemId);
`);
edit(CONS, `unitCost: d.unitCost, refType: 'consignment', refId: id, byUser: req.user.email });
`, `unitCost: d.unitCost, refType: 'consignment', refId: id, byUser: req.user.email });
      await this.stock.assertPriced(m, d.itemId);
`);
edit(INV, `unitCost: d.unitCost ?? 0, note: 'توريد', byUser: req.user.email });
`, `unitCost: d.unitCost ?? 0, note: 'توريد', byUser: req.user.email });
        await this.stock.assertPriced(m, d.itemId);
`);
edit(PHARM, `        note: 'استلام من شاشة الصيدلية',
        byUser: by,
      });
`, `        note: 'استلام من شاشة الصيدلية',
        byUser: by,
      });
      await this.stock.assertPriced(m, item.id);
`);
edit(PAGE, `placeholder="التكلفة" required />
`, `placeholder="التكلفة" required />
        <input name="salePrice" type="number" min={0.01} step="0.01" placeholder="سعر البيع (للأدوية)" />
`);

edit(PAGE, `['minQty', 'qty', 'unitCost'].includes(k)`, `['minQty', 'qty', 'unitCost', 'salePrice'].includes(k)`);

// الكتابة بس بعد ما كل التعديلات تنجح
for (const [p, text] of Object.entries(files)) {
  fs.copyFileSync(p, p + '.bak-pricing');
  fs.writeFileSync(p, text.replace(/\n/g, eol[p]));
  console.log('OK', p);
}
console.log('تم. اقفل الـ api والـ web وشغلهم تاني');
