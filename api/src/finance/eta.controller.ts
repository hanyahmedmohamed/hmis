import { BadRequestException, Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { DataSource } from 'typeorm';

class SaveDto {
  @IsOptional() @IsString() @MaxLength(200) party?: string;
  @IsObject() data: Record<string, string>;
}

type Item = { id: string; description: string; quantity: number; unitPrice: string; companyShare: string | null };
type Inv = { id: string; number: string; date: Date; total: string; insurerShare: string; insurerName: string | null; patient: string; companyId: string | null; companyName: string | null; items: Item[] };
type Code = { name: string; code: string; type: string | null };
type Settings = Record<string, string | undefined>;

const REQUIRED: [string, string][] = [['taxId', 'الرقم الضريبي'], ['name', 'اسم المنشأة'], ['activityCode', 'كود النشاط'], ['branchId', 'كود الفرع'],
  ['governate', 'المحافظة'], ['regionCity', 'المدينة'], ['street', 'الشارع'], ['buildingNumber', 'رقم المبنى']];
const round = (n: number) => Math.round(n * 100000) / 100000;

export function buildDoc(kind: 'invoice' | 'receipt', inv: Inv, s: Settings, party: Settings, codes: Map<string, Code>) {
  const errors = REQUIRED.filter(([k]) => !s[k]).map(([, l]) => 'إعدادات المنشأة: ' + l);
  const total = Number(inv.total);
  const insurer = Number(inv.insurerShare);
  const ratio = total ? insurer / total : 0;
  const lines = inv.items.map((i) => {
    const full = i.quantity * Number(i.unitPrice);
    const company = i.companyShare !== null ? Number(i.companyShare) : full * ratio;
    const amount = round(kind === 'invoice' ? company : full - company);
    const c = codes.get(i.description.trim());
    if (!c && amount > 0) errors.push('خدمة من غير كود: ' + i.description);
    return { i, c, amount };
  }).filter((l) => l.amount > 0);
  const sum = round(lines.reduce((a, l) => a + l.amount, 0));
  const expected = kind === 'invoice' ? insurer : total - insurer;
  if (Math.abs(sum - expected) > 0.01) errors.push('مجموع البنود (' + sum.toFixed(2) + ') مش مطابق للمطلوب (' + expected.toFixed(2) + ')');
  const address = { country: 'EG', governate: s.governate, regionCity: s.regionCity, street: s.street, buildingNumber: s.buildingNumber };
  const date = new Date(inv.date).toISOString().slice(0, 19) + 'Z';
  const item = (l: (typeof lines)[number]) => ({
    internalCode: l.i.id, description: l.i.description, itemType: l.c?.type ?? 'EGS', itemCode: l.c?.code ?? '', unitType: 'EA', quantity: l.i.quantity,
  });
  let document: object;
  if (kind === 'invoice') {
    if (!inv.companyId) errors.push('الجهة دي مش متسجلة في شاشة الشركات');
    if (!party.taxId) errors.push('الرقم الضريبي للشركة');
    if (!party.governate || !party.regionCity || !party.street || !party.buildingNumber) errors.push('عنوان الشركة');
    document = {
      issuer: { type: 'B', id: s.taxId, name: s.name, address: { branchID: s.branchId, ...address } },
      receiver: { type: 'B', id: party.taxId, name: inv.companyName ?? inv.insurerName, address: { country: 'EG', governate: party.governate, regionCity: party.regionCity, street: party.street, buildingNumber: party.buildingNumber } },
      documentType: 'I', documentTypeVersion: '1.0', dateTimeIssued: date, taxpayerActivityCode: s.activityCode, internalID: inv.number,
      invoiceLines: lines.map((l) => ({ ...item(l), unitValue: { currencySold: 'EGP', amountEGP: round(l.amount / l.i.quantity) },
        salesTotal: l.amount, netTotal: l.amount, total: l.amount, valueDifference: 0, totalTaxableFees: 0, itemsDiscount: 0, taxableItems: [] })),
      totalSalesAmount: sum, totalDiscountAmount: 0, netAmount: sum, taxTotals: [], extraDiscountAmount: 0, totalItemsDiscountAmount: 0, totalAmount: sum,
    };
  } else {
    if (!s.posSerial) errors.push('إعدادات المنشأة: سيريال نقطة البيع');
    document = {
      header: { dateTimeIssued: date, receiptNumber: inv.number, uuid: '', previousUUID: '', currency: 'EGP' },
      documentType: { receiptType: 'S', typeVersion: '1.2' },
      seller: { rin: s.taxId, companyTradeName: s.name, branchCode: s.branchId, branchAddress: address, deviceSerialNumber: s.posSerial, activityCode: s.activityCode },
      buyer: { type: 'P', name: inv.patient },
      itemData: lines.map((l) => ({ ...item(l), unitPrice: round(l.amount / l.i.quantity), totalSale: l.amount, netSale: l.amount, total: l.amount })),
      totalSales: sum, netAmount: sum, totalAmount: sum, paymentMethod: 'C',
    };
  }
  return { id: inv.id + kind, kind, number: inv.number, date, party: kind === 'invoice' ? (inv.companyName ?? inv.insurerName) : inv.patient, total: sum, errors: [...new Set(errors)], document };
}

@Controller('finance/eta')
@UseGuards(AuthGuard('jwt'))
export class EtaController {
  constructor(private db: DataSource) {}

  @Get()
  async list(@Query('from') from: string, @Query('to') to: string) {
    const day = /^\d{4}-\d{2}-\d{2}$/;
    if (!day.test(from ?? '') || !day.test(to ?? '')) throw new BadRequestException('حدد الفترة');
    const [set, parties, codes, invoices, companies] = await Promise.all([
      this.db.query('SELECT "data" FROM "eta_settings" WHERE "id" = 1'),
      this.db.query('SELECT "name", "data" FROM "eta_parties"'),
      this.db.query('SELECT "name", "code", "type" FROM "finance_setup" WHERE "kind" = \'eta-codes\''),
      this.db.query(`SELECT i."id", i."number", i."createdAt" AS "date", i."total", i."insurerShare", i."insurerName", p."fullName" AS "patient", co."id" AS "companyId", co."name" AS "companyName",
          json_agg(json_build_object('id', t."id", 'description', t."description", 'quantity', t."quantity", 'unitPrice', t."unitPrice", 'companyShare', t."companyShare")) AS "items"
        FROM "invoices" i JOIN "patients" p ON p."id" = i."patientId" JOIN "invoice_items" t ON t."invoiceId" = i."id"
        LEFT JOIN "visits" v ON v."id" = i."encounterId" LEFT JOIN "admissions" a ON a."id" = i."encounterId"
        LEFT JOIN "companies" co ON co."id" = COALESCE(v."companyId", a."companyId", (SELECT c."id" FROM "companies" c WHERE c."name" = i."insurerName" LIMIT 1)) AND NOT co."isCash"
        WHERE i."status" <> 'void' AND i."createdAt" >= $1::date AND i."createdAt" < $2::date + 1
        GROUP BY i."id", p."fullName", co."id", co."name" ORDER BY i."createdAt" DESC LIMIT 500`, [from, to]),
      this.db.query('SELECT "id", "name" FROM "companies" WHERE NOT "isCash" ORDER BY "name"'),
    ]);
    const settings: Settings = set[0]?.data ?? {};
    const byName = new Map<string, Settings>((parties as { name: string; data: Settings }[]).map((p) => [p.name, p.data]));
    const byService = new Map<string, Code>((codes as Code[]).map((c) => [c.name.trim(), c]));
    const docs = (invoices as Inv[]).flatMap((inv) => {
      const out: ReturnType<typeof buildDoc>[] = [];
      if (Number(inv.insurerShare) > 0) out.push(buildDoc('invoice', inv, settings, byName.get(inv.companyId ?? '') ?? {}, byService));
      if (Number(inv.total) > Number(inv.insurerShare)) out.push(buildDoc('receipt', inv, settings, {}, byService));
      return out;
    });
    return { settings, parties: Object.fromEntries(byName), companies, docs };
  }

  @Post()
  async save(@Body() d: SaveDto) {
    if (d.party) await this.db.query('INSERT INTO "eta_parties" ("name", "data") VALUES ($1, $2) ON CONFLICT ("name") DO UPDATE SET "data" = EXCLUDED."data"', [d.party, JSON.stringify(d.data)]);
    else await this.db.query('INSERT INTO "eta_settings" ("id", "data") VALUES (1, $1) ON CONFLICT ("id") DO UPDATE SET "data" = EXCLUDED."data"', [JSON.stringify(d.data)]);
    return { ok: true };
  }
}
