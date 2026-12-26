// تسعير الإقامة والعمليات: بيستخدمه الدخول والتحويل وتغيير شركة المريض
import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { toCents } from '../common/rules';
import { effectivePrices } from '../inventory/list-pricing';
import { PricesController } from '../inventory/prices.controller';
import { DayLine } from './stay';
import { OperationSnapshot } from './ward.entity';

// بنود اليوم الواحد: سعر الإقامة + خدمات النوع + سطر الخدمة الطبية
export async function dayLines(db: DataSource, bedId: string, companyId: string | null, listId: string | null): Promise<{ label: string; bedId: string; lines: DayLine[] }> {
  const [room] = await db.query(
    `SELECT b."number", r."name" AS "room", f."name" AS "floor", t."id" AS "typeId", t."name" AS "type", t."serviceId"
     FROM "beds" b JOIN "rooms" r ON r."id" = b."roomId" JOIN "floors" f ON f."id" = r."floorId"
     JOIN "accommodation_types" t ON t."id" = r."typeId" WHERE b."id" = $1`,
    [bedId],
  );
  if (!room) throw new BadRequestException('السرير مش مربوط بغرفة ونوع إقامة');
  const extra: { serviceId: string; qty: number }[] = await db.query('SELECT "serviceId", "qty" FROM "accommodation_services" WHERE "typeId" = $1', [room.typeId]);
  const items = [{ serviceId: room.serviceId as string, qty: 1 }, ...extra];
  const ids = items.map((i) => i.serviceId);
  const found: { id: string; name: string; category: string }[] = await db.query('SELECT "id", "name", "category" FROM "price_list" WHERE "id" = ANY($1::uuid[])', [ids]);
  const names = new Map(found.map((r) => [r.id, r.name]));
  const categories = new Map(found.map((r) => [r.id, r.category]));

  // لو فيه خدمة من غير سعر نقول اسمها بدل ما تنزل بصفر
  const [list] = companyId
    ? await db.query('SELECT "listId" AS "id" FROM "companies" WHERE "id" = $1', [companyId])
    : await db.query('SELECT "id" FROM "price_lists" WHERE CASE WHEN $1::uuid IS NULL THEN "isDefault" ELSE "id" = $1::uuid END', [listId]);
  if (!list) throw new BadRequestException('الشركة أو قايمة الأسعار مش موجودة');
  const priced = await effectivePrices(db, list.id);
  const special: { serviceId: string }[] = companyId
    ? await db.query('SELECT "serviceId" FROM "company_service_prices" WHERE "companyId" = $1', [companyId])
    : [];
  const missing = ids.filter((id) => !priced.has(id) && !special.some((s) => s.serviceId === id));
  if (missing.length) throw new BadRequestException(`خدمات مش مسعّرة في قايمة الأسعار: ${missing.map((id) => names.get(id)).join('، ')}`);

  const quote = await new PricesController(db).quoteBasket(items, companyId ?? undefined, list.id);
  const lines: DayLine[] = [
    ...quote.lines.map((l) => ({ name: names.get(l.serviceId)!, qty: l.qty, unitCents: toCents(l.unitPrice), category: categories.get(l.serviceId) })),
    ...quote.feeLines.map((f) => ({ name: `خدمة طبية ${f.category}`, qty: 1, unitCents: toCents(f.amount), category: f.category, fee: true })),
  ];
  return { label: `${room.floor} / ${room.room} / سرير ${room.number}`, bedId, lines };
}

// سعر العملية من قايمة المريض مع حدودها
export async function operationSnapshot(db: DataSource, serviceId: string, companyId: string | null, listId: string | null): Promise<OperationSnapshot> {
  const [op] = await db.query(
    'SELECT o.*, s."name", s."category" FROM "operation_packages" o JOIN "price_list" s ON s."id" = o."serviceId" WHERE o."serviceId" = $1',
    [serviceId],
  );
  if (!op) throw new BadRequestException('العملية مش متظبطة');
  const [list] = companyId
    ? await db.query('SELECT "listId" AS "id" FROM "companies" WHERE "id" = $1', [companyId])
    : await db.query('SELECT "id" FROM "price_lists" WHERE CASE WHEN $1::uuid IS NULL THEN "isDefault" ELSE "id" = $1::uuid END', [listId]);
  if (!list) throw new BadRequestException('الشركة أو قايمة الأسعار مش موجودة');
  const special = companyId
    ? await db.query('SELECT 1 FROM "company_service_prices" WHERE "companyId" = $1 AND "serviceId" = $2', [companyId, serviceId])
    : [];
  if (!special.length && !(await effectivePrices(db, list.id)).has(serviceId)) {
    throw new BadRequestException(`العملية مش مسعّرة في قايمة الأسعار: ${op.name}`);
  }
  const quote = await new PricesController(db).quoteBasket([{ serviceId, qty: 1 }], companyId ?? undefined, list.id);
  const priceCents = [...quote.lines.map((l) => toCents(l.unitPrice)), ...quote.feeLines.map((f) => toCents(f.amount))].reduce((a, b) => a + b, 0);
  const services = await db.query('SELECT "serviceId", "qty" FROM "operation_services" WHERE "operationId" = $1', [serviceId]);
  const feeCents = quote.feeLines.reduce((a, f) => a + toCents(f.amount), 0);
  return { services, serviceId, name: op.name, category: op.category, feeCents, priceCents, stayDays: op.stayDays, suppliesLimit: op.suppliesLimit, drugsLimit: op.drugsLimit };
}
