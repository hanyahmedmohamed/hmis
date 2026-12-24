import { MigrationInterface, QueryRunner } from 'typeorm';

// سعر البيع بيتثبّت وقت الصرف أو تسوية العهدة، فتغيير سعر الصنف بعد كده ميغيرش الحسابات القديمة
export class LockDispensePrice1802131200000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    for (const t of ['patient_order_lines', 'custody_settlements', 'prescription_items']) {
      await q.query(`ALTER TABLE "${t}" ADD COLUMN "unitPrice" numeric(12,2)`);
    }
    // الحركات القديمة بتاخد السعر الحالي
    await q.query('UPDATE "patient_order_lines" l SET "unitPrice" = i."salePrice" FROM "inv_items" i WHERE i."id" = l."itemId" AND l."dispensedQty" > 0');
    await q.query('UPDATE "custody_settlements" s SET "unitPrice" = i."salePrice" FROM "custody_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE l."id" = s."lineId"');
    await q.query(`UPDATE "prescription_items" it SET "unitPrice" = d."salePrice" FROM "drugs" d, "prescriptions" p WHERE d."id" = it."drugId" AND p."id" = it."prescriptionId" AND p."status" = 'dispensed'`);

    await q.query(`CREATE FUNCTION lock_order_line_price() RETURNS trigger AS $$
      BEGIN
        IF NEW."unitPrice" IS NULL AND NEW."dispensedQty" > 0 THEN
          SELECT "salePrice" INTO NEW."unitPrice" FROM "inv_items" WHERE "id" = NEW."itemId";
        END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);
    await q.query('CREATE TRIGGER "trg_order_line_price" BEFORE INSERT OR UPDATE ON "patient_order_lines" FOR EACH ROW EXECUTE FUNCTION lock_order_line_price()');

    await q.query(`CREATE FUNCTION lock_settlement_price() RETURNS trigger AS $$
      BEGIN
        IF NEW."unitPrice" IS NULL THEN
          SELECT i."salePrice" INTO NEW."unitPrice" FROM "custody_lines" l JOIN "inv_items" i ON i."id" = l."itemId" WHERE l."id" = NEW."lineId";
        END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);
    await q.query('CREATE TRIGGER "trg_settlement_price" BEFORE INSERT ON "custody_settlements" FOR EACH ROW EXECUTE FUNCTION lock_settlement_price()');

    await q.query(`CREATE FUNCTION lock_rx_price() RETURNS trigger AS $$
      BEGIN
        UPDATE "prescription_items" it SET "unitPrice" = d."salePrice" FROM "drugs" d
        WHERE it."prescriptionId" = NEW."id" AND d."id" = it."drugId" AND it."unitPrice" IS NULL;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);
    await q.query(`CREATE TRIGGER "trg_rx_price" AFTER UPDATE ON "prescriptions" FOR EACH ROW WHEN (NEW."status" = 'dispensed') EXECUTE FUNCTION lock_rx_price()`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TRIGGER "trg_order_line_price" ON "patient_order_lines"');
    await q.query('DROP TRIGGER "trg_settlement_price" ON "custody_settlements"');
    await q.query('DROP TRIGGER "trg_rx_price" ON "prescriptions"');
    await q.query('DROP FUNCTION lock_order_line_price, lock_settlement_price, lock_rx_price');
    for (const t of ['patient_order_lines', 'custody_settlements', 'prescription_items']) {
      await q.query(`ALTER TABLE "${t}" DROP COLUMN "unitPrice"`);
    }
  }
}
