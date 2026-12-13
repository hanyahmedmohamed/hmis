import { billableDays, COMPATIBLE, fromCents, toCents } from './rules';

describe('money', () => {
  it('0.1 + 0.2 = 0.30 without float errors', () => {
    expect(fromCents(toCents(0.1) + toCents(0.2))).toBe('0.30');
  });

  it('75.5 x 2 + 300 = 451.00', () => {
    expect(fromCents(2 * toCents(75.5) + toCents(300))).toBe('451.00');
  });
});

describe('billableDays', () => {
  const t = (iso: string) => new Date(iso);

  it('same moment is 1 day minimum', () => {
    expect(billableDays(t('2027-01-01T10:00:00Z'), t('2027-01-01T10:00:00Z'))).toBe(1);
  });

  it('any part of a day counts as a full day', () => {
    expect(billableDays(t('2027-01-01T10:00:00Z'), t('2027-01-02T10:01:00Z'))).toBe(2);
  });

  it('exactly 24h is 1 day', () => {
    expect(billableDays(t('2027-01-01T10:00:00Z'), t('2027-01-02T10:00:00Z'))).toBe(1);
  });
});

describe('blood compatibility', () => {
  it('O- patient accepts only O-', () => {
    expect(COMPATIBLE['O-']).toEqual(['O-']);
  });

  it('AB+ accepts every type', () => {
    expect(COMPATIBLE['AB+']).toHaveLength(8);
  });

  it('A+ never accepts B or AB blood', () => {
    expect(COMPATIBLE['A+'].some((t) => t.startsWith('B') || t.startsWith('AB'))).toBe(false);
  });

  it('Rh-negative patients never get Rh-positive blood', () => {
    for (const type of ['O-', 'A-', 'B-', 'AB-']) {
      expect(COMPATIBLE[type].every((d) => d.endsWith('-'))).toBe(true);
    }
  });
});