import { computeTotals, applyBasisPoints, percentToBasisPoints, unitPriceOf, LIMITS } from '../src/utils/pricing.js';

const line = (unitPrice, qty = 1) => ({ unitPrice, qty });

describe('percentToBasisPoints', () => {
  test.each([
    [0, 0],
    [5, 500],
    [7.5, 750],
    [12.25, 1225],
    [100, 10000],
    [0.01, 1],
    [4.35, 435], // 4.35*100 = 434.99999999999994 in floating point
    [8.2, 820],
  ])('%s%% -> %s bp', (pct, bp) => expect(percentToBasisPoints(pct)).toBe(bp));

  test.each([[-1], [100.01], [5.123], [NaN], [Infinity], ['5'], [null]])('rejects %p', (bad) => {
    expect(() => percentToBasisPoints(bad)).toThrow(RangeError);
  });
});

describe('applyBasisPoints (round half up)', () => {
  test.each([
    // amount, bp, expected
    [10, 500, 1], // 0.5   -> 1  (half goes up)
    [30, 500, 2], // 1.5   -> 2
    [10, 490, 0], // 0.49  -> 0
    [11, 450, 0], // 0.495 -> 0
    [100, 750, 8], // 7.5  -> 8
    [99, 750, 7], // 7.425 -> 7
    [12000, 500, 600],
    [12001, 500, 600], // 600.05 -> 600
    [12010, 500, 601], // 600.5  -> 601
    [0, 500, 0],
    [12345, 0, 0],
  ])('%i paisa at %i bp = %i', (amount, bp, expected) => expect(applyBasisPoints(amount, bp)).toBe(expected));
});

describe('computeTotals', () => {
  test('simple order with VAT and service charge', () => {
    expect(computeTotals([line(12000)], 5, 10)).toEqual({
      lines: [{ unitPrice: 12000, qty: 1, lineTotal: 12000 }],
      subtotal: 12000,
      vat: 600,
      serviceCharge: 1200,
      discount: 0,
      total: 13800,
    });
  });

  test('multiple lines and quantities', () => {
    const t = computeTotals([line(25000, 2), line(8050, 3), line(1, 1)], 5, 5);
    expect(t.subtotal).toBe(50000 + 24150 + 1);
    expect(t.vat).toBe(Math.floor((74151 * 500 + 5000) / 10000)); // 3707.55 -> 3708
    expect(t.vat).toBe(3708);
    expect(t.serviceCharge).toBe(3708);
    expect(t.total).toBe(74151 + 3708 + 3708);
  });

  test('VAT and service charge are each computed on the subtotal, not on each other', () => {
    const t = computeTotals([line(10000)], 10, 10);
    expect(t.vat).toBe(1000);
    expect(t.serviceCharge).toBe(1000); // not 1100
    expect(t.total).toBe(12000);
  });

  test('each amount is rounded separately (rounding can differ from rounding the sum)', () => {
    const t = computeTotals([line(10)], 5, 5); // 0.5 + 0.5 -> 1 + 1, not round(1.0)=1
    expect(t.vat + t.serviceCharge).toBe(2);
    expect(t.total).toBe(12);
  });

  test('fractional percentages (7.5 %)', () => {
    expect(computeTotals([line(100)], 7.5, 0)).toMatchObject({ vat: 8, serviceCharge: 0, total: 108 });
  });

  test('zero rates', () => {
    expect(computeTotals([line(5000, 2)], 0, 0)).toMatchObject({ subtotal: 10000, vat: 0, serviceCharge: 0, total: 10000 });
  });

  test('defaults: no VAT, no service charge, no discount', () => {
    expect(computeTotals([line(5000)])).toMatchObject({ vat: 0, serviceCharge: 0, discount: 0, total: 5000 });
  });

  test('discount is subtracted and cannot exceed the total', () => {
    expect(computeTotals([line(10000)], 5, 0, 500).total).toBe(10000 + 500 - 500);
    expect(computeTotals([line(10000)], 0, 0, 10000).total).toBe(0);
    expect(() => computeTotals([line(10000)], 0, 0, 10001)).toThrow(RangeError);
    expect(() => computeTotals([line(10000)], 0, 0, -1)).toThrow(RangeError);
    expect(() => computeTotals([line(10000)], 0, 0, 1.5)).toThrow(RangeError);
  });

  test('does not mutate its input', () => {
    const items = [line(100, 2)];
    const copy = JSON.parse(JSON.stringify(items));
    computeTotals(items, 5, 5);
    expect(items).toEqual(copy);
  });

  test('extra properties on items are ignored (snapshots, notes...)', () => {
    expect(computeTotals([{ unitPrice: 100, qty: 2, name: 'x', note: 'y' }]).subtotal).toBe(200);
  });
});

describe('computeTotals — limits and invalid input', () => {
  test('maximum order stays exact: 30 lines x qty 20 x ৳100,000', () => {
    const items = Array.from({ length: LIMITS.maxLines }, () => line(LIMITS.maxUnitPrice, LIMITS.maxQty));
    const t = computeTotals(items, 100, 100);
    expect(t.subtotal).toBe(30 * 20 * 10_000_000);
    expect(t.vat).toBe(t.subtotal);
    expect(t.total).toBe(t.subtotal * 3);
    expect(Number.isSafeInteger(t.total)).toBe(true);
  });

  test.each([
    ['no lines', []],
    ['31 lines', Array.from({ length: 31 }, () => line(100))],
    ['not an array', null],
    ['zero qty', [line(100, 0)]],
    ['qty 21', [line(100, 21)]],
    ['fractional qty', [line(100, 1.5)]],
    ['zero price', [line(0)]],
    ['negative price', [line(-5)]],
    ['fractional price (taka as float)', [line(120.5)]],
    ['price too large', [line(LIMITS.maxUnitPrice + 1)]],
    ['string price', [{ unitPrice: '100', qty: 1 }]],
    ['NaN price', [line(NaN)]],
    ['missing qty', [{ unitPrice: 100 }]],
  ])('rejects %s', (_label, items) => {
    expect(() => computeTotals(items, 5, 5)).toThrow(RangeError);
  });

  test('rejects an invalid VAT or service percentage', () => {
    expect(() => computeTotals([line(100)], -1, 0)).toThrow(RangeError);
    expect(() => computeTotals([line(100)], 0, 101)).toThrow(RangeError);
    expect(() => computeTotals([line(100)], 5.555, 0)).toThrow(RangeError);
  });
});

describe('unitPriceOf', () => {
  test('adds the variant delta', () => {
    expect(unitPriceOf(10000, 2500)).toBe(12500);
    expect(unitPriceOf(10000, -2500)).toBe(7500);
    expect(unitPriceOf(10000)).toBe(10000);
  });
  test('result must stay within 1..max', () => {
    expect(() => unitPriceOf(100, -100)).toThrow(RangeError);
    expect(() => unitPriceOf(100, -101)).toThrow(RangeError);
    expect(() => unitPriceOf(LIMITS.maxUnitPrice, 1)).toThrow(RangeError);
    expect(() => unitPriceOf(100.5, 0)).toThrow(RangeError);
    expect(() => unitPriceOf(100, 0.5)).toThrow(RangeError);
  });
});

describe('computeTotals matches an exact BigInt reference on random orders', () => {
  // Deterministic PRNG so failures are reproducible.
  let seed = 123456789;
  const rand = (n) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % n;
  };
  const halfUp = (num, den) => (2n * num + den) / (2n * den); // BigInt floor((num/den) + 1/2)

  test('2000 random orders', () => {
    for (let i = 0; i < 2000; i++) {
      const n = 1 + rand(LIMITS.maxLines);
      const items = Array.from({ length: n }, () => ({ unitPrice: 1 + rand(2_000_000), qty: 1 + rand(LIMITS.maxQty) }));
      const vatBp = rand(10001);
      const svcBp = rand(10001);
      const got = computeTotals(items, vatBp / 100, svcBp / 100);

      const sub = items.reduce((a, it) => a + BigInt(it.unitPrice) * BigInt(it.qty), 0n);
      const vat = halfUp(sub * BigInt(vatBp), 10000n);
      const svc = halfUp(sub * BigInt(svcBp), 10000n);
      expect([got.subtotal, got.vat, got.serviceCharge, got.total].map(BigInt)).toEqual([sub, vat, svc, sub + vat + svc]);
    }
  });
});
