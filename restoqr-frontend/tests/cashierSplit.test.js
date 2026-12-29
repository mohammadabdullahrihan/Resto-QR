import { MAX_PEOPLE, percentOf, splitShares } from '../src/features/cashier/split.js';

const total = (shares) => shares.reduce((n, s) => n + s.paisa * s.count, 0);
const people = (shares) => shares.reduce((n, s) => n + s.count, 0);

describe('splitShares (D97)', () => {
  test('an even bill is one amount', () => {
    expect(splitShares(21500, 2)).toEqual([{ paisa: 10750, count: 2 }]);
    expect(splitShares(21500, 1)).toEqual([{ paisa: 21500, count: 1 }]);
  });

  test('a bill that does not divide gives the first few one paisa more, never losing or inventing a paisa', () => {
    expect(splitShares(21500, 3)).toEqual([{ paisa: 7167, count: 2 }, { paisa: 7166, count: 1 }]);
    expect(splitShares(10, 4)).toEqual([{ paisa: 3, count: 2 }, { paisa: 2, count: 2 }]);
  });

  test('the shares always add up to the bill and to the number of people', () => {
    for (let t = 0; t < 400; t += 7) {
      for (let n = 1; n <= MAX_PEOPLE; n++) {
        const shares = splitShares(t * 137 + 1, n);
        expect(total(shares)).toBe(t * 137 + 1);
        expect(people(shares)).toBe(n);
        expect(shares[0].paisa - shares[shares.length - 1].paisa).toBeLessThanOrEqual(1); // nobody pays more than one paisa above anybody
      }
    }
  });

  test('the number of people is kept between 1 and the maximum, and nonsense counts as one', () => {
    expect(people(splitShares(1000, 0))).toBe(1);
    expect(people(splitShares(1000, -3))).toBe(1);
    expect(people(splitShares(1000, 99))).toBe(MAX_PEOPLE);
    expect(people(splitShares(1000, 'x'))).toBe(1);
    expect(people(splitShares(1000, 2.9))).toBe(2);
  });
});

describe('percentOf', () => {
  test('whole paisa, half rounded up, like the server totals', () => {
    expect(percentOf(21500, 10)).toBe(2150);
    expect(percentOf(21500, 5)).toBe(1075);
    expect(percentOf(1050, 5)).toBe(53); // 52.5 -> 53
    expect(percentOf(1049, 5)).toBe(52); // 52.45 -> 52
    expect(percentOf(0, 10)).toBe(0);
    expect(Number.isInteger(percentOf(12345, 7))).toBe(true);
  });
});
