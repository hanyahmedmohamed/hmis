import { splitShares } from './shares';

const r = (o: object) => ({ category: null, serviceId: null, type: null, value: null, maxCompany: null, ...o });
const xray = [{ id: 'x', category: 'أشعة', quantity: 1, unitCents: 50000 }, { id: 'f', parentId: 'x', feeOf: 'x', category: 'أشعة', quantity: 1, unitCents: 5000 }];

describe('splitShares', () => {
  it('نسبة الزيارة بتغلب على العقد، وتحمّل البند بيغلب عليها', () => {
    const rules = [r({ type: 'pct', value: 20 })];
    expect(splitShares(xray, rules, undefined, 50).company).toEqual([25000, 2500]);
    expect(splitShares([{ ...xray[0], copayType: 'pct', copayValue: 0 }, xray[1]], rules, undefined, 50).company).toEqual([50000, 5000]);
  });
  it('نسبة، والخدمة الطبية بنفس التقسيم', () => {
    expect(splitShares(xray, [r({ type: 'pct', value: 20 })]).company).toEqual([40000, 4000]);
  });
  it('مبلغ ثابت', () => {
    expect(splitShares(xray, [r({ category: 'أشعة', type: 'amount', value: 50 })]).company).toEqual([45000, 4500]);
  });
  it('حد القسم وحد العقد', () => {
    expect(splitShares(xray, [r({ category: 'أشعة', maxCompany: 220 })]).total).toBe(22000);
    expect(splitShares(xray, [r({ maxCompany: 300 })], { total: 20000, byCategory: {} }).total).toBe(10000);
  });
  it('فئتين إقامة وخدمة طبية واحدة', () => {
    const lines = [
      { key: 's', category: 'إقامة', quantity: 1, unitCents: 30000 }, { key: 's', category: 'إقامة', quantity: 1, unitCents: 10000 },
      { feeOf: 's', category: 'إقامة', quantity: 1, unitCents: 4000 },
    ];
    expect(splitShares(lines, [r({ type: 'pct', value: 50 })]).company).toEqual([15000, 5000, 2000]);
  });
});

it('الصنف المستثنى على المريض كله حتى لو الزيارة ليها نسبة', () => {
  const r = splitShares([{ quantity: 1, unitCents: 1000, excluded: true }, { quantity: 1, unitCents: 1000 }], [], undefined, 20);
  expect(r.company).toEqual([0, 800]);
});
