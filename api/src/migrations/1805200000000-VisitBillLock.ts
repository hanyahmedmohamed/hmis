import { MigrationInterface, QueryRunner } from 'typeorm';

export class VisitBillLock1805200000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE SEQUENCE "encounter_seq"');
    for (const t of ['visits', 'admissions']) {
      await q.query(`ALTER TABLE "${t}" ADD COLUMN "encounterNo" bigint, ADD COLUMN "billClosedAt" timestamptz, ADD COLUMN "billClosedBy" varchar`);
    }
    // القديم بياخد أرقام بترتيب تاريخه، داخلي وخارجي مع بعض
    await q.query(`CREATE TEMP TABLE "enc_tmp" AS SELECT "id", row_number() OVER (ORDER BY "at", "id") AS "n"
      FROM (SELECT "id", "createdAt" AS "at" FROM "visits" UNION ALL SELECT "id", "admittedAt" FROM "admissions") x`);
    for (const t of ['visits', 'admissions']) {
      await q.query(`UPDATE "${t}" v SET "encounterNo" = e."n" FROM "enc_tmp" e WHERE e."id" = v."id"`);
      await q.query(`ALTER TABLE "${t}" ALTER COLUMN "encounterNo" SET DEFAULT nextval('encounter_seq'), ALTER COLUMN "encounterNo" SET NOT NULL`);
      await q.query(`CREATE UNIQUE INDEX "uq_${t}_encounter_no" ON "${t}" ("encounterNo")`);
    }
    await q.query(`SELECT setval('encounter_seq', COALESCE((SELECT max("n") FROM "enc_tmp"), 0) + 1, false)`);
    await q.query('DROP TABLE "enc_tmp"');
    await q.query(`CREATE TABLE "bill_events" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "refId" uuid NOT NULL, "action" varchar NOT NULL,
      "reason" varchar, "byUser" varchar NOT NULL, "at" timestamptz NOT NULL DEFAULT now())`);

    // القفل في قاعدة البيانات، فأي شاشة بتحاول تعدّل في فاتورة مقفولة بتترفض
    await q.query(`CREATE FUNCTION assert_bill_open(ref uuid) RETURNS void AS $$
      BEGIN
        IF EXISTS (SELECT 1 FROM "visits" WHERE "id" = ref AND "billClosedAt" IS NOT NULL)
           OR EXISTS (SELECT 1 FROM "admissions" WHERE "id" = ref AND "billClosedAt" IS NOT NULL) THEN
          RAISE EXCEPTION 'BILL_CLOSED';
        END IF;
      END $$ LANGUAGE plpgsql`);
    // التحصيل وإصدار الفاتورة مسموحين بعد القفل، عشان كده بنقارن أعمدة المحتوى بس
    await q.query(`CREATE FUNCTION guard_bill() RETURNS trigger AS $$
      DECLARE o jsonb; n jsonb; r jsonb; ref uuid; k text; changed boolean := TG_OP <> 'UPDATE';
      BEGIN
        IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
        IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
        r := COALESCE(n, o);
        IF TG_OP = 'UPDATE' THEN
          FOREACH k IN ARRAY TG_ARGV LOOP
            IF (o -> k) IS DISTINCT FROM (n -> k) AND NOT (TG_TABLE_NAME = 'patient_charges' AND k = 'status' AND n ->> 'status' = 'paid') THEN changed := true; END IF;
          END LOOP;
        END IF;
        IF changed THEN
          IF TG_TABLE_NAME = 'patient_order_lines' THEN
            SELECT COALESCE("visitId", "admissionId") INTO ref FROM "patient_orders" WHERE "id" = (r ->> 'orderId')::uuid;
          ELSE
            ref := COALESCE(r ->> 'visitId', r ->> 'admissionId')::uuid;
          END IF;
          PERFORM assert_bill_open(ref);
        END IF;
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);
    const guarded: [string, string][] = [
      ['patient_charges', "'qty','unitPrice','description','discountPct','copayType','copayValue','companyId','serviceId','status'"],
      ['patient_order_lines', "'itemId','qty','dispensedQty','returnedQty','unitPrice'"],
      ['custody_settlements', "'qty','unitPrice','status'"],
      ['prescriptions', "'status'"],
    ];
    for (const [t, cols] of guarded) {
      await q.query(`CREATE TRIGGER "trg_bill_lock" BEFORE INSERT OR UPDATE OR DELETE ON "${t}" FOR EACH ROW EXECUTE FUNCTION guard_bill(${cols})`);
    }
    await q.query(`CREATE FUNCTION guard_admission_ops() RETURNS trigger AS $$
      BEGIN
        IF OLD."billClosedAt" IS NOT NULL AND NEW."billClosedAt" IS NOT NULL AND to_jsonb(OLD) -> 'operation' IS DISTINCT FROM to_jsonb(NEW) -> 'operation' THEN
          RAISE EXCEPTION 'BILL_CLOSED';
        END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql`);
    await q.query('CREATE TRIGGER "trg_bill_lock_ops" BEFORE UPDATE ON "admissions" FOR EACH ROW EXECUTE FUNCTION guard_admission_ops()');
  }

  async down(q: QueryRunner): Promise<void> {
    for (const t of ['patient_charges', 'patient_order_lines', 'custody_settlements', 'prescriptions']) await q.query(`DROP TRIGGER "trg_bill_lock" ON "${t}"`);
    await q.query('DROP TRIGGER "trg_bill_lock_ops" ON "admissions"');
    await q.query('DROP FUNCTION guard_bill, guard_admission_ops, assert_bill_open');
    await q.query('DROP TABLE "bill_events"');
    for (const t of ['visits', 'admissions']) await q.query(`ALTER TABLE "${t}" DROP COLUMN "encounterNo", DROP COLUMN "billClosedAt", DROP COLUMN "billClosedBy"`);
    await q.query('DROP SEQUENCE "encounter_seq"');
  }
}
