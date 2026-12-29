import { MigrationInterface, QueryRunner } from 'typeorm';

// السعر صفر معناه "لسه متسعّرش"، فمينفعش يتقفل على بند المريض
export class FixZeroItemPrices1803700000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE OR REPLACE FUNCTION lock_order_line_price() RETURNS trigger AS $$
      BEGIN
        IF NEW."unitPrice" IS NULL AND NEW."dispensedQty" > 0 THEN
          SELECT NULLIF("salePrice", 0) INTO NEW."unitPrice" FROM "inv_items" WHERE "id" = NEW."itemId";
        END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);
    await q.query(`CREATE OR REPLACE FUNCTION lock_settlement_price() RETURNS trigger AS $$
      BEGIN
        IF NEW."unitPrice" IS NULL THEN
          SELECT NULLIF(i."salePrice", 0) INTO NEW."unitPrice" FROM "custody_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE l."id" = NEW."lineId";
        END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);

    // توحيد السعر بين الدواء وصنف المخزن لو واحد منهم بس متسعّر
    await q.query('UPDATE "inv_items" i SET "salePrice" = d."salePrice" FROM "drugs" d WHERE d."id" = i."drugId" AND i."salePrice" = 0 AND d."salePrice" > 0');
    await q.query('UPDATE "drugs" d SET "salePrice" = i."salePrice" FROM "inv_items" i WHERE i."drugId" = d."id" AND d."salePrice" = 0 AND i."salePrice" > 0');

    // البنود اللي اتقفلت بصفر ولسه منزلتش في فاتورة ترجع تاخد سعر الصنف
    await q.query('UPDATE "patient_order_lines" SET "unitPrice" = NULL WHERE "unitPrice" = 0 AND "invoicedQty" = 0');
    await q.query('UPDATE "custody_settlements" SET "unitPrice" = NULL WHERE "unitPrice" = 0 AND "invoiceId" IS NULL');
  }
  async down(): Promise<void> {
    // تصحيح بيانات، مفيش رجوع
  }
}
