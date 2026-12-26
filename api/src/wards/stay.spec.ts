import { Segment, stayCharges } from './stay';

const seg = (from: string, label: string, price: number): Segment => ({
  from, label, lines: [{ name: 'إقامة', qty: 1, unitCents: price }, { name: 'رعاية طبية', qty: 2, unitCents: 1000 }],
});
const at = (iso: string) => new Date(iso);
const A = seg('2027-01-01T10:00:00Z', 'A', 50000);

describe('stayCharges', () => {
  it('counts one day with its services for any stay up to 24h', () => {
    const r = stayCharges([A], at('2027-01-02T10:00:00Z'));
    expect(r.days).toBe(1);
    expect(r.totalCents).toBe(52000);
  });

  it('starts a new day after 24h', () => {
    expect(stayCharges([A], at('2027-01-02T10:01:00Z')).totalCents).toBe(104000);
  });

  it('skips the days included in an operation', () => {
    expect(stayCharges([A], at('2027-01-02T09:00:00Z'), [{ stayDays: 1 }]).totalCents).toBe(0);
    expect(stayCharges([A], at('2027-01-03T09:00:00Z'), [{ stayDays: 1 }]).totalCents).toBe(52000);
  });

  it('starts the free days on the operation day', () => {
    const op = { stayDays: 1, addedAt: '2027-01-03T12:00:00Z' };
    expect(stayCharges([A], at('2027-01-04T09:00:00Z'), [op]).totalCents).toBe(104000);
  });

  it('does not charge a day twice on transfer; new price starts with the next day', () => {
    const B = seg('2027-01-01T15:00:00Z', 'B', 90000);
    expect(stayCharges([A, B], at('2027-01-01T20:00:00Z')).totalCents).toBe(52000);
    expect(stayCharges([A, B], at('2027-01-02T12:00:00Z')).totalCents).toBe(52000 + 92000);
  });
});

describe('coverIncluded', () => {
  it('bills only what exceeds the package quantities', () => {
    const { coverIncluded } = require('./stay');
    const lines = [{ serviceId: 'a', quantity: 1 }, { serviceId: 'a', quantity: 3 }, { serviceId: 'b', quantity: 1 }];
    const ops = [{ services: [{ serviceId: 'a', qty: 1 }] }, { services: [{ serviceId: 'a', qty: 1 }] }];
    expect(coverIncluded(lines, ops)).toEqual([{ serviceId: 'a', quantity: 2 }, { serviceId: 'b', quantity: 1 }]);
  });
});

describe('coverIncluded مع الباكدج', () => {
  it('الخدمة الطبية على اللي بيتدفع بس', () => {
    const { coverIncluded } = require('./stay');
    const lines = [
      { id: 'p', serviceId: 'a', quantity: 4, unitCents: 10000 },
      { parentId: 'p', quantity: 2, unitCents: -10000 },
      { parentId: 'p', quantity: 1, unitCents: 2000 },
    ];
    const out = coverIncluded(lines, [{ services: [{ serviceId: 'a', qty: 1 }] }]);
    expect(out.map((l: { quantity: number; unitCents: number }) => [l.quantity, l.unitCents])).toEqual([[3, 10000], [2, -10000], [1, 1000]]);
  });
});
