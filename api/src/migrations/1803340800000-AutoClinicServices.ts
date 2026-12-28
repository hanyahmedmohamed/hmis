import { MigrationInterface, QueryRunner } from 'typeorm';

const TYPES = "'كشف', 'استشارة', 'جلسة', 'زيارات متابعة', 'تقييم (اول زيارة)', 'كشف منزلي'";

export class AutoClinicServices1803340800000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(`INSERT INTO "visit_types" ("name") SELECT unnest(ARRAY[${TYPES}]) ON CONFLICT ("name") DO NOTHING`);
    await q.query(`UPDATE "visit_types" SET "isActive" = ("name" IN (${TYPES}))`);

    await q.query(`CREATE FUNCTION add_clinic_services(cid uuid) RETURNS void AS $$
      DECLARE t record; full_name varchar; sid uuid;
      BEGIN
        FOR t IN SELECT "id", "name" FROM "visit_types" WHERE "name" IN (${TYPES}) LOOP
          CONTINUE WHEN EXISTS (SELECT 1 FROM "clinic_services" WHERE "clinicId" = cid AND "visitTypeId" = t."id");
          SELECT t."name" || ' - ' || "name" INTO full_name FROM "clinics" WHERE "id" = cid;
          INSERT INTO "price_list" ("code", "name", "category", "price")
            VALUES ('CS-' || upper(substr(gen_random_uuid()::text, 1, 8)), full_name, 'عيادات', 0) ON CONFLICT ("name") DO NOTHING;
          SELECT "id" INTO sid FROM "price_list" WHERE "name" = full_name;
          INSERT INTO "clinic_services" ("clinicId", "visitTypeId", "serviceId") VALUES (cid, t."id", sid) ON CONFLICT DO NOTHING;
        END LOOP;
      END $$ LANGUAGE plpgsql`);

    await q.query(`CREATE FUNCTION on_clinic_insert() RETURNS trigger AS $$
      BEGIN PERFORM add_clinic_services(NEW."id"); RETURN NEW; END $$ LANGUAGE plpgsql`);
    await q.query(`CREATE TRIGGER clinic_services_auto AFTER INSERT ON "clinics" FOR EACH ROW EXECUTE FUNCTION on_clinic_insert()`);

    // العيادات الموجودة
    await q.query('SELECT add_clinic_services("id") FROM "clinics"');
  }
  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TRIGGER clinic_services_auto ON "clinics"');
    await q.query('DROP FUNCTION on_clinic_insert()');
    await q.query('DROP FUNCTION add_clinic_services(uuid)');
  }
}
