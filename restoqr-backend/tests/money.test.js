import { toPaisa, fromPaisa, formatTaka, isPaisa, assertPaisa, MAX_PAISA } from '../src/utils/money.js';

describe('toPaisa (string maths, no floats)', () => {
  test.each([
    ['120', 12000],
    ['120.5', 12050],
    ['120.50', 12050],
    ['0.05', 5],
    ['0', 0],
    ['1,200.50', 120050],
    [' 75 ', 7500],
    [120, 12000],
    [120.5, 12050],
    ['0.1', 10],
    [19.99, 1999], // 19.99 * 100 = 1998.9999999999998 in floating point
  ])('%p -> %p', (input, paisa) => expect(toPaisa(input)).toBe(paisa));

  test.each([[''], ['abc'], ['1.234'], ['-5'], ['1e3'], ['12.'], ['.5'], [NaN], [Infinity], [null], [undefined], [{}], ['99999999999']])(
    'rejects %p',
    (bad) => expect(toPaisa(bad)).toBeNull(),
  );
});

describe('fromPaisa / formatTaka', () => {
  test('fromPaisa keeps two decimals', () => {
    expect(fromPaisa(12050)).toBe('120.50');
    expect(fromPaisa(12000)).toBe('120.00');
    expect(fromPaisa(5)).toBe('0.05');
    expect(fromPaisa(0)).toBe('0.00');
  });

  test.each([
    [12000, '৳120'],
    [12050, '৳120.50'],
    [5, '৳0.05'],
    [0, '৳0'],
    [99900, '৳999'], // below 1,000 taka: no separator
    [100000, '৳1,000'], // from 1,000 taka: comma
    [999999, '৳9,999.99'],
    [1000000, '৳10,000'],
    [1250000, '৳12,500'],
    [123456789, '৳1,234,567.89'],
  ])('formatTaka(%i) = %s', (paisa, text) => expect(formatTaka(paisa)).toBe(text));

  test('round trip', () => {
    for (const p of [0, 1, 99, 100, 12345, 99999999]) expect(toPaisa(fromPaisa(p))).toBe(p);
  });
});

describe('validation', () => {
  test('isPaisa / assertPaisa', () => {
    expect(isPaisa(0)).toBe(true);
    expect(isPaisa(MAX_PAISA)).toBe(true);
    for (const bad of [-1, 1.5, MAX_PAISA + 1, NaN, '5', null]) expect(isPaisa(bad)).toBe(false);
    expect(() => assertPaisa(1.5, 'price')).toThrow(/price must be an integer/);
    expect(assertPaisa(10)).toBe(10);
    expect(() => formatTaka(-1)).toThrow(RangeError);
    expect(() => fromPaisa(0.5)).toThrow(RangeError);
  });
});
