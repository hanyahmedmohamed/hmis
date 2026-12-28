export interface ListCopay { serviceId: string; type: 'pct' | 'amount'; value: string }

// تحمّل القايمة، ولو مبنية على قايمة تانية بتورث منها، والأقرب هو اللي يغلب
export function listCopay(db: { query: (sql: string, params: unknown[]) => Promise<any> }, listId: string): Promise<ListCopay[]> {
  return db.query(
    `WITH RECURSIVE chain AS (
       SELECT "id", "baseListId", 0 AS depth FROM "price_lists" WHERE "id" = $1
       UNION ALL
       SELECT l."id", l."baseListId", c.depth + 1 FROM "price_lists" l JOIN chain c ON l."id" = c."baseListId" WHERE c.depth < 20)
     SELECT DISTINCT ON (lc."serviceId") lc."serviceId", lc."type", lc."value"
     FROM chain c JOIN "list_copay" lc ON lc."listId" = c."id"
     ORDER BY lc."serviceId", c.depth`,
    [listId],
  );
}
