import { dhakaDate, isDhakaDay, dhakaDayBounds, dhakaRangeBounds, dhakaDaysInRange, DHAKA_TZ } from '../src/utils/time.js';

describe('dhakaDate', () => {
  test.each([
    ['2026-12-19T00:00:00.000Z', '2026-12-19'], // 06:00 Dhaka
    ['2026-12-19T17:59:59.999Z', '2026-12-19'], // 23:59:59.999 Dhaka
    ['2026-12-19T18:00:00.000Z', '2026-12-20'], // exactly midnight Dhaka
    ['2026-12-31T18:00:00.000Z', '2027-01-01'], // year rollover
    ['2024-02-28T18:00:00.000Z', '2024-02-29'], // leap day
  ])('%s -> %s', (iso, day) => expect(dhakaDate(new Date(iso))).toBe(day));

  test('accepts strings and rejects garbage', () => {
    expect(dhakaDate('2026-12-19T20:00:00Z')).toBe('2026-12-20');
    expect(() => dhakaDate('nope')).toThrow(RangeError);
  });

  test('matches the platform tz database (guards the fixed UTC+6 assumption)', () => {
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: DHAKA_TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
    for (let ms = Date.UTC(2020, 0, 1); ms < Date.UTC(2031, 0, 1); ms += 37 * 3600 * 1000 + 12345) {
      expect(dhakaDate(new Date(ms))).toBe(fmt.format(new Date(ms)));
    }
  });
});

describe('day bounds', () => {
  test('one Dhaka day = [prev-day 18:00Z, day 18:00Z)', () => {
    const { start, end } = dhakaDayBounds('2026-12-19');
    expect(start.toISOString()).toBe('2026-12-18T18:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-19T18:00:00.000Z');
  });

  test('an order at 00:00 Dhaka belongs to the new day, 23:59 to the old one', () => {
    const d19 = dhakaDayBounds('2026-12-19');
    const justBefore = new Date('2026-12-19T17:59:59.999Z');
    const midnight = new Date('2026-12-19T18:00:00.000Z');
    expect(justBefore >= d19.start && justBefore < d19.end).toBe(true);
    expect(midnight < d19.end).toBe(false);
    expect(dhakaDate(midnight)).toBe('2026-12-20');
  });

  test('ranges are inclusive of both days', () => {
    const r = dhakaRangeBounds('2026-12-19', '2026-12-21');
    expect(r.start.toISOString()).toBe('2026-12-18T18:00:00.000Z');
    expect(r.end.toISOString()).toBe('2026-12-21T18:00:00.000Z');
    expect(dhakaDaysInRange('2026-12-19', '2026-12-19')).toBe(1);
    expect(dhakaDaysInRange('2026-12-19', '2026-12-21')).toBe(3);
    expect(dhakaDaysInRange('2026-01-01', '2026-12-31')).toBe(365);
    expect(dhakaDaysInRange('2024-01-01', '2024-12-31')).toBe(366);
  });

  test('validation', () => {
    for (const bad of ['2026-02-30', '2026-13-01', '2026-1-1', '19-12-2026', '', null, undefined, 20261219]) {
      expect(isDhakaDay(bad)).toBe(false);
      expect(() => dhakaDayBounds(bad)).toThrow(RangeError);
    }
    expect(isDhakaDay('2024-02-29')).toBe(true);
    expect(isDhakaDay('2026-02-29')).toBe(false);
    expect(() => dhakaRangeBounds('2026-12-20', '2026-12-19')).toThrow(/before/);
  });
});
