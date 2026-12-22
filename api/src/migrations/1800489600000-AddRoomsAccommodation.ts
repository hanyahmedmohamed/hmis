import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRoomsAccommodation1800489600000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE TABLE "floors" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL UNIQUE)');
    await q.query('CREATE TABLE "accommodation_types" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL UNIQUE, "serviceId" uuid NOT NULL REFERENCES "price_list"("id"))');
    await q.query('CREATE TABLE "accommodation_services" ("typeId" uuid NOT NULL REFERENCES "accommodation_types"("id") ON DELETE CASCADE, "serviceId" uuid NOT NULL REFERENCES "price_list"("id"), "qty" int NOT NULL DEFAULT 1 CHECK ("qty" > 0), PRIMARY KEY ("typeId", "serviceId"))');
    await q.query('CREATE TABLE "rooms" ("id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "name" varchar NOT NULL, "floorId" uuid NOT NULL REFERENCES "floors"("id"), "typeId" uuid NOT NULL REFERENCES "accommodation_types"("id"), UNIQUE ("floorId", "name"))');
    await q.query('ALTER TABLE "beds" ADD COLUMN "roomId" uuid REFERENCES "rooms"("id")');
    await q.query('CREATE UNIQUE INDEX "beds_room_number_uq" ON "beds" ("roomId", "number")');
    await q.query('ALTER TABLE "admissions" ADD COLUMN "companyId" uuid REFERENCES "companies"("id"), ADD COLUMN "segments" jsonb');
    await q.query(`INSERT INTO "service_categories" ("name") VALUES ('إقامة') ON CONFLICT DO NOTHING`);

    // ---- نقل البيانات القديمة: العنبر بيبقى دور، ونوع السرير بيبقى نوع إقامة وغرفة ----
    await q.query('INSERT INTO "floors" ("name") SELECT "name" FROM "wards"');
    const old: [string, string, number][] = [['general', 'عادي', 500], ['semi_deluxe', 'نص فاخر', 900], ['deluxe', 'فاخر', 1500]];
    for (const [key, label, fallback] of old) {
      const [used] = await q.query('SELECT 1 FROM "beds" WHERE "type"::text = $1 LIMIT 1', [key]);
      if (!used) continue;
      const [rate] = await q.query('SELECT "dailyRate" FROM "bed_rates" WHERE "type"::text = $1', [key]);
      const price = rate?.dailyRate ?? fallback;
      const [s] = await q.query(
        `INSERT INTO "price_list" ("code", "name", "category", "price") VALUES ($1, $2, 'إقامة', $3)
         ON CONFLICT ("name") DO UPDATE SET "price" = EXCLUDED."price" RETURNING "id"`,
        [`ACC-${key.toUpperCase()}`, `إقامة - ${label}`, price],
      );
      await q.query('INSERT INTO "list_prices" ("listId", "serviceId", "price") SELECT "id", $1, $2 FROM "price_lists" WHERE "isDefault" ON CONFLICT DO NOTHING', [s.id, price]);
      const [t] = await q.query('INSERT INTO "accommodation_types" ("name", "serviceId") VALUES ($1, $2) RETURNING "id"', [label, s.id]);
      await q.query(
        `INSERT INTO "rooms" ("name", "floorId", "typeId")
         SELECT DISTINCT $1::varchar, f."id", $2::uuid FROM "beds" b JOIN "wards" w ON w."id" = b."wardId" JOIN "floors" f ON f."name" = w."name"
         WHERE b."type"::text = $3`,
        [label, t.id, key],
      );
      await q.query(
        `UPDATE "beds" b SET "roomId" = r."id" FROM "wards" w, "floors" f, "rooms" r
         WHERE b."wardId" = w."id" AND f."name" = w."name" AND r."floorId" = f."id" AND r."typeId" = $1 AND b."type"::text = $2`,
        [t.id, key],
      );
    }

    // المرضى المقيمين دلوقتي: بيكمّلوا بنفس سعرهم القديم
    await q.query(`UPDATE "admissions" a SET "segments" = jsonb_build_array(jsonb_build_object(
        'from', to_char(a."currentSince" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'label', 'سرير ' || b."number",
        'lines', jsonb_build_array(jsonb_build_object('name', 'إقامة', 'qty', 1, 'unitCents', round(a."dailyRate" * 100)::bigint))))
      FROM "beds" b WHERE b."id" = a."bedId" AND a."dischargedAt" IS NULL`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('ALTER TABLE "admissions" DROP COLUMN "segments", DROP COLUMN "companyId"');
    await q.query('DROP INDEX "beds_room_number_uq"');
    await q.query('ALTER TABLE "beds" DROP COLUMN "roomId"');
    await q.query('DROP TABLE "rooms", "accommodation_services", "accommodation_types", "floors"');
  }
}
