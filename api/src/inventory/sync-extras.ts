import { EntityManager } from 'typeorm';

export const PACKAGES = 'باكدجات';

interface Row {
  id: string; kind: string; patientId: string; visitId: string | null; admissionId: string | null; companyId: string | null;
  serviceId: string | null; category: string; description: string; qty: number; unitPrice: string; feePct: string;
  status: string; invoiceId: string | null; parentId: string | null; packageChargeId: string | null; createdBy: string; discountPct: string;
}

// بيعيد حساب سطور خصم الباكدج والخدمة الطبية لزيارة أو دخول. المدفوع واللي في فاتورة مبيتلمسش
export async function syncExtras(m: EntityManager, refId: string) {
  const ref = '("visitId" = $1 OR "admissionId" = $1)';
  await m.query(`DELETE FROM "patient_charges" WHERE ${ref} AND "parentId" IS NOT NULL AND "status" <> 'paid' AND "invoiceId" IS NULL AND "refundReceiptId" IS NULL`, [refId]);
  const rows: Row[] = await m.query(`SELECT * FROM "patient_charges" WHERE ${ref} AND "status" <> 'cancelled' ORDER BY "createdAt", "id" FOR UPDATE`, [refId]);
  const parents = rows.filter((r) => !r.parentId);

  // المتاح من كل باكدج محمّل على المريض
  const pool: { chargeId: string; serviceId: string; left: number }[] = [];
  for (const p of parents.filter((r) => r.category === PACKAGES)) {
    const items: { serviceId: string; qty: number }[] = await m.query(
      'SELECT "serviceId", sum("qty")::int AS "qty" FROM "package_items" WHERE "packageId" = $1 AND "serviceId" IS NOT NULL GROUP BY 1', [p.serviceId]);
    for (const i of items) pool.push({ chargeId: p.id, serviceId: i.serviceId, left: i.qty * p.qty });
  }
  // اللي اتخصم قبل كده على بنود اتدفعت أو نزلت في فاتورة
  for (const c of rows.filter((r) => r.packageChargeId)) {
    const serviceId = parents.find((p) => p.id === c.parentId)?.serviceId;
    const slot = pool.find((s) => s.chargeId === c.packageChargeId && s.serviceId === serviceId);
    if (slot) slot.left -= c.qty;
  }

  const insert = (p: Row, description: string, qty: number, cents: number, packageChargeId: string | null) => m.query(
    `INSERT INTO "patient_charges" ("kind", "patientId", "visitId", "admissionId", "companyId", "category", "description", "qty", "unitPrice", "createdBy", "parentId", "packageChargeId")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [p.kind, p.patientId, p.visitId, p.admissionId, p.companyId, p.category, description, qty, cents / 100, p.createdBy, p.id, packageChargeId]);

  for (const p of parents) {
    if (p.status === 'paid' || p.invoiceId) continue;
    const unit = Math.round(Number(p.unitPrice) * 100);
    let free = 0;
    for (const slot of pool) {
      if (p.category === PACKAGES || !unit || slot.serviceId !== p.serviceId) continue;
      const take = Math.min(p.qty - free, slot.left);
      if (take <= 0) continue;
      slot.left -= take;
      free += take;
      await insert(p, `ضمن الباكدج: ${p.description}`, take, -unit, slot.chargeId);
    }
    const fee = Math.round((unit * (p.qty - free) * Number(p.feePct)) / 100);
    if (fee > 0) await insert(p, `خدمة طبية ${p.category}: ${p.description}`, 1, fee, null);
    // خصم المريض على الصافي (بعد الباكدج ومع الخدمة الطبية)
    const discount = Math.round(((unit * (p.qty - free) + Math.max(fee, 0)) * Number(p.discountPct)) / 100);
    if (discount > 0) await insert(p, `خصم ${Number(p.discountPct)}%: ${p.description}`, 1, -discount, null);
  }
}
