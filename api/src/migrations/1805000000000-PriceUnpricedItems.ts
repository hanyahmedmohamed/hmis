import { MigrationInterface, QueryRunner } from 'typeorm';

// الأصناف اللي سعر بيعها صفر: الدوا ياخد سعر جدول الأدوية، والمستلزم من الشرائح على متوسط التكلفة
export class PriceUnpricedItems1805000000000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query('UPDATE "inv_items" i SET "salePrice" = d."salePrice" FROM "drugs" d WHERE d."id" = i."drugId" AND i."salePrice" = 0 AND d."salePrice" > 0');
    await q.query(`UPDATE "inv_items" i SET "salePrice" = (
        SELECT round(CASE WHEN t."kind" = 'markup' THEN i."avgCost" * (1 + t."pct" / 100) ELSE i."avgCost" * t."pct" / 100 END, 2)
        FROM "pricing_tiers" t WHERE t."fromCost" <= i."avgCost" AND (t."toCost" IS NULL OR i."avgCost" < t."toCost")
        ORDER BY t."fromCost" DESC LIMIT 1)
      WHERE i."salePrice" = 0 AND i."drugId" IS NULL AND COALESCE(i."itemType", '') <> 'drug' AND i."avgCost" > 0
        AND EXISTS (SELECT 1 FROM "pricing_tiers" t WHERE t."fromCost" <= i."avgCost" AND (t."toCost" IS NULL OR i."avgCost" < t."toCost"))`);
  }
  async down(): Promise<void> {
    // تصحيح بيانات، مفيش رجوع
  }
}
