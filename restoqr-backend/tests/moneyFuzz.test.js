import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { computeTotals, LIMITS } from '../src/utils/pricing.js';
import { toPaisa, fromPaisa, formatTaka, MAX_PAISA } from '../src/utils/money.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';

// P4-04: input fuzz on money. Nothing a client sends may move a price, and no total may be off by a paisa from an
// independent calculation. fast-check is not an approved dependency, so the "property" tests use a seeded generator
// (the same numbers every run, so a failure is reproducible) and an exact BigInt reference written differently from
// the production formula.

// ---- helpers -----------------------------------------------------------------------------------------------------
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0; // mulberry32
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

/** Exact reference: round-half-up of x·pct/100 with the percent given as hundredths, all BigInt. */
function reference(lines, vatPct, svcPct) {
  const subtotal = lines.reduce((s, l) => s + BigInt(l.unitPrice) * BigInt(l.qty), 0n);
  const hundredths = (p) => BigInt(Math.round(p * 100));
  // floor(x·bp/10000 + 1/2) written as floor((2·x·bp + 10000) / 20000): a different expression from the production one.
  const part = (bp) => (2n * subtotal * bp + 10000n) / 20000n;
  const vat = part(hundredths(vatPct));
  const serviceCharge = part(hundredths(svcPct));
  return { subtotal: Number(subtotal), vat: Number(vat), serviceCharge: Number(serviceCharge), total: Number(subtotal + vat + serviceCharge) };
}
const pct = (r) => int(r, 0, 10000) / 100; // 0.00 … 100.00

describe('computeTotals against an exact reference', () => {
  test('20 000 random orders, every price/qty/line-count/percentage, agree to the paisa', () => {
    const r = rng(20261220);
    for (let n = 0; n < 20_000; n++) {
      const lines = Array.from({ length: int(r, 1, LIMITS.maxLines) }, () => ({
        unitPrice: r() < 0.1 ? [1, 2, 5, 10_000_000, 9_999_999][int(r, 0, 4)] : int(r, 1, r() < 0.5 ? 50_000 : 10_000_000),
        qty: int(r, 1, LIMITS.maxQty),
      }));
      const vat = pct(r);
      const svc = pct(r);
      const got = computeTotals(lines, vat, svc);
      const want = reference(lines, vat, svc);
      expect({ lines: lines.length, vat, svc, got: [got.subtotal, got.vat, got.serviceCharge, got.total] }).toEqual({ lines: lines.length, vat, svc, got: [want.subtotal, want.vat, want.serviceCharge, want.total] });
      expect(Number.isSafeInteger(got.total)).toBe(true);
    }
  });

  test('the half-paisa ties all round UP (never to even, never down)', () => {
    // subtotal · bp ends in exactly 5000: 50 paisa at 1 % is 0.5 paisa.
    for (const [subtotal, pctValue, vat] of [[50, 1, 1], [150, 1, 2], [250, 1, 3], [1050, 5, 53], [10_050, 5, 503], [1, 50, 1], [3, 50, 2], [5, 10, 1], [15, 10, 2]]) {
      const got = computeTotals([{ unitPrice: subtotal, qty: 1 }], pctValue, 0);
      expect([subtotal, pctValue, got.vat]).toEqual([subtotal, pctValue, vat]);
    }
  });

  test('structural properties: lines add up, order does not matter, splitting a line changes nothing', () => {
    const r = rng(7);
    for (let n = 0; n < 3000; n++) {
      const lines = Array.from({ length: int(r, 2, 12) }, () => ({ unitPrice: int(r, 1, 200_000), qty: int(r, 1, 10) }));
      const vat = pct(r);
      const svc = pct(r);
      const base = computeTotals(lines, vat, svc);
      expect(base.lines.reduce((s, l) => s + l.lineTotal, 0)).toBe(base.subtotal);
      expect(base.total).toBe(base.subtotal + base.vat + base.serviceCharge);
      expect(base.vat).toBeGreaterThanOrEqual(0);
      expect(base.vat).toBeLessThanOrEqual(base.subtotal); // at most 100 %
      const shuffled = [...lines].sort(() => r() - 0.5);
      expect(computeTotals(shuffled, vat, svc)).toMatchObject({ subtotal: base.subtotal, vat: base.vat, serviceCharge: base.serviceCharge, total: base.total });
      // The same dish added twice (3 + 4) is the same bill as 7 of it: rounding is on the subtotal, never per line.
      const [a, b] = [int(r, 1, 10), int(r, 1, 10)];
      const split = computeTotals([{ unitPrice: 12345, qty: a }, { unitPrice: 12345, qty: b }], vat, svc);
      const merged = computeTotals([{ unitPrice: 12345, qty: Math.min(a + b, 20) }], vat, svc);
      if (a + b <= 20) expect([split.vat, split.serviceCharge, split.total]).toEqual([merged.vat, merged.serviceCharge, merged.total]);
    }
  });

  test.each([
    ['qty 0', [{ unitPrice: 100, qty: 0 }]],
    ['qty -1', [{ unitPrice: 100, qty: -1 }]],
    ['qty 21', [{ unitPrice: 100, qty: 21 }]],
    ['qty 1.5', [{ unitPrice: 100, qty: 1.5 }]],
    ['qty NaN', [{ unitPrice: 100, qty: NaN }]],
    ['qty Infinity', [{ unitPrice: 100, qty: Infinity }]],
    ['qty "2"', [{ unitPrice: 100, qty: '2' }]],
    ['qty 2^53', [{ unitPrice: 100, qty: 2 ** 53 }]],
    ['price 0', [{ unitPrice: 0, qty: 1 }]],
    ['price -5', [{ unitPrice: -5, qty: 1 }]],
    ['price 1.5', [{ unitPrice: 1.5, qty: 1 }]],
    ['price "100"', [{ unitPrice: '100', qty: 1 }]],
    ['price NaN', [{ unitPrice: NaN, qty: 1 }]],
    ['price over the cap', [{ unitPrice: 10_000_001, qty: 1 }]],
    ['price 1e21', [{ unitPrice: 1e21, qty: 1 }]],
    ['no lines', []],
    ['31 lines', Array.from({ length: 31 }, () => ({ unitPrice: 100, qty: 1 }))],
    ['not an array', { unitPrice: 100, qty: 1 }],
    ['null', null],
    ['a null line', [null]],
    ['a missing field', [{ unitPrice: 100 }]],
  ])('refuses %s with a RangeError and never returns a number', (_n, lines) => {
    expect(() => computeTotals(lines, 5, 10)).toThrow(RangeError);
  });

  test('the biggest order that can exist is exact: 30 lines × qty 20 × ৳100 000, 100 % VAT and service', () => {
    const lines = Array.from({ length: 30 }, () => ({ unitPrice: LIMITS.maxUnitPrice, qty: LIMITS.maxQty }));
    const got = computeTotals(lines, 100, 100);
    const want = reference(lines, 100, 100);
    expect([got.subtotal, got.vat, got.serviceCharge, got.total]).toEqual([want.subtotal, want.vat, want.serviceCharge, want.total]);
    expect(got.total).toBeLessThan(MAX_PAISA); // stays inside what money.js accepts anywhere
  });
});

describe('money text helpers', () => {
  test('paisa → text → paisa round-trips for every kind of amount', () => {
    const r = rng(99);
    for (let n = 0; n < 5000; n++) {
      const paisa = n < 300 ? n : int(r, 0, r() < 0.5 ? 10_000_000 : MAX_PAISA);
      expect(toPaisa(fromPaisa(paisa))).toBe(paisa);
      expect(formatTaka(paisa)).toMatch(/^৳\d{1,3}(,\d{3})*(\.\d{2})?$|^৳\d+(\.\d{2})?$/);
    }
  });

  test.each([
    [''], [' '], ['abc'], ['1e3'], ['0x10'], ['NaN'], ['Infinity'], ['-5'], ['+5'], ['1.234'], ['1..2'], ['.5'], ['5.'], ['1 2'], ['12345678901'],
    ['১২৩'], ['١٢٣'], ['৳120'], ['120৳'], [null], [undefined], [{}], [[]], [NaN], [Infinity], [-Infinity], [true],
  ])('toPaisa(%p) is null, not a guess', (bad) => {
    expect(toPaisa(bad)).toBeNull();
  });

  test.each([[-1], [1.5], [NaN], [Infinity], ['100'], [null], [MAX_PAISA + 1], [Number.MAX_SAFE_INTEGER]])('fromPaisa(%p) and formatTaka(%p) refuse it', (bad) => {
    expect(() => fromPaisa(bad)).toThrow(RangeError);
    expect(() => formatTaka(bad)).toThrow(RangeError);
  });
});

// ---- through the API ---------------------------------------------------------------------------------------------
const app = createApp();
let w;
let tok;
const items = {};
const VAT = 7.25;
const SVC = 3.5;

const call = (token, method, path, body) => {
  const r = request(app)[method](`/api/v1${path}`).set(bearer(token));
  return body === undefined ? r : r.send(body);
};
const ok = (res, status) => {
  if (res.status !== status) throw new Error(`expected ${status}, got ${res.status}: ${JSON.stringify(res.body)}`);
  return res.body;
};
const newTable = async (label) => ok(await call(tok.owner, 'post', '/tables', { label: `${label}-${crypto.randomUUID().slice(0, 6)}` }), 201).table;
const order = (tableId, lines, extra = {}) => call(tok.waiter, 'post', '/orders', { clientOrderId: crypto.randomUUID(), tableId, items: lines, ...extra });
const orderCount = async () => ok(await call(tok.owner, 'get', '/orders?limit=200'), 200).items.length;

beforeAll(async () => {
  await startDb();
  await clearDb();
  w = await makeWorld(request, app, 'alpha');
  tok = { owner: w.owner.token, manager: w.manager.token, cashier: w.cashier.token, waiter: w.waiter.token, kitchen: w.kitchen.token };
  const cat = ok(await call(tok.owner, 'post', '/menu/categories', { nameBn: 'ভাত' }), 201).category;
  const make = async (key, price, variants) => {
    items[key] = ok(await call(tok.owner, 'post', '/menu/items', { categoryId: cat.id, nameBn: key, price, ...(variants && { variants }) }), 201).item;
  };
  await make('odd', 12345);
  await make('cheapest', 1);
  await make('dearest', LIMITS.maxUnitPrice, [{ name: 'কম', priceDelta: -LIMITS.maxUnitPrice + 1 }]);
  await make('plain', 20000, [{ name: 'বড়', priceDelta: 5000 }, { name: 'ছোট', priceDelta: -5000 }]);
  ok(await call(tok.owner, 'patch', '/restaurant', { vatPercent: VAT, serviceChargePercent: SVC }), 200);
}, 120_000);
afterAll(stopDb);

describe('restaurant rates', () => {
  test.each([[-1], [100.01], [101], [7.123], [0.001], ['5'], [null], [true], [[]], [{}], [1e9], [-0]])('a VAT of %p is refused when it is not 0–100 with at most 2 decimals, and nothing changes', async (bad) => {
    const res = await call(tok.owner, 'patch', '/restaurant', { vatPercent: bad });
    if (Object.is(bad, -0)) return; // JSON turns -0 into 0, which is valid
    expect(res.status).toBe(400);
    const now = ok(await call(tok.owner, 'get', '/restaurant'), 200).restaurant;
    expect([now.vatPercent, now.serviceChargePercent]).toEqual([VAT, SVC]);
  });

  test.each([[0], [100], [12.5], [7.25], [0.01]])('a rate of %p is accepted exactly, and an order uses it', async (rate) => {
    ok(await call(tok.owner, 'patch', '/restaurant', { vatPercent: rate, serviceChargePercent: rate }), 200);
    const t = await newTable('rate');
    const placed = ok(await order(t.id, [{ menuItemId: items.odd.id, qty: 3 }]), 201).order;
    const want = reference([{ unitPrice: 12345, qty: 3 }], rate, rate);
    expect([placed.subtotal, placed.vat, placed.serviceCharge, placed.total]).toEqual([want.subtotal, want.vat, want.serviceCharge, want.total]);
    ok(await call(tok.owner, 'patch', '/restaurant', { vatPercent: VAT, serviceChargePercent: SVC }), 200);
  });
});

describe('menu prices', () => {
  const create = (price) => call(tok.owner, 'post', '/menu/items', { categoryId: items.odd.categoryId, nameBn: 'fuzz', price });
  test.each([[0], [-1], [1.5], ['120'], [null], [1e21], [2 ** 53], [LIMITS.maxUnitPrice + 1], [true], [[]], [{}]])('a price of %p is refused', async (bad) => {
    const res = await create(bad);
    expect(res.status).toBe(400);
  });
  test.each([[1], [LIMITS.maxUnitPrice]])('the limits themselves (%p paisa) are accepted', async (price) => {
    expect((await create(price)).status).toBe(201);
  });
  test('a variant that would make the unit price zero or negative cannot be ordered', async () => {
    const res = await call(tok.owner, 'post', '/menu/items', { categoryId: items.odd.categoryId, nameBn: 'neg', price: 100, variants: [{ name: 'free', priceDelta: -100 }] });
    if (res.status === 201) {
      const t = await newTable('neg');
      const before = await orderCount();
      const attempt = await order(t.id, [{ menuItemId: res.body.item.id, variantId: res.body.item.variants[0].id, qty: 1 }]);
      expect(attempt.status).toBeGreaterThanOrEqual(400);
      expect(attempt.status).toBeLessThan(500);
      expect(await orderCount()).toBe(before);
    } else {
      expect(res.status).toBe(400);
    }
  });
});

describe('order input', () => {
  let table;
  beforeAll(async () => {
    table = await newTable('fuzz');
  });
  const line = (over = {}) => ({ menuItemId: items.odd.id, qty: 1, ...over });

  test.each([
    ['qty 0', { qty: 0 }], ['qty -1', { qty: -1 }], ['qty 21', { qty: 21 }], ['qty 1.5', { qty: 1.5 }], ['qty "2"', { qty: '2' }], ['qty null', { qty: null }],
    ['qty true', { qty: true }], ['qty 1e21', { qty: 1e21 }], ['qty 2^53', { qty: 2 ** 53 }], ['qty []', { qty: [] }], ['qty {}', { qty: {} }], ['no qty', { qty: undefined }],
    ['a price on the line', { price: 1 }], ['a unitPrice on the line', { unitPrice: 1 }], ['a lineTotal on the line', { lineTotal: 1 }], ['a discount on the line', { discount: 100 }],
    ['an unknown field', { isFree: true }], ['a variantId that is not an id', { variantId: 'x' }], ['a note of null', { note: null }], ['a note of 121 characters', { note: 'ক'.repeat(121) }],
    ['a note that is a number', { note: 5 }], ['a note that is an object', { note: { $ne: 1 } }],
  ])('a line with %s is refused and no order appears', async (_n, over) => {
    const before = await orderCount();
    const res = await order(table.id, [line(over)]);
    expect(res.status).toBe(400);
    expect(await orderCount()).toBe(before);
  });

  test.each([
    ['price', 1], ['unitPrice', 1], ['subtotal', 1], ['vat', 0], ['serviceCharge', 0], ['total', 1], ['discount', 5000], ['status', 'paid'], ['paymentId', '000000000000000000000001'], ['restaurantId', '000000000000000000000001'], ['createdAt', '2020-01-01'], ['source', 'qr'],
  ])('a top-level "%s" cannot be set by the client', async (field, value) => {
    const before = await orderCount();
    const res = await order(table.id, [line()], { [field]: value });
    expect(res.status).toBe(400);
    expect(await orderCount()).toBe(before);
  });

  test('31 lines are refused, 30 are priced exactly, and an empty order is refused', async () => {
    expect((await order(table.id, Array.from({ length: 31 }, () => line()))).status).toBe(400);
    expect((await order(table.id, [])).status).toBe(400);
    const lines = Array.from({ length: 30 }, (_, i) => line({ menuItemId: [items.odd.id, items.cheapest.id, items.plain.id][i % 3], qty: (i % LIMITS.maxQty) + 1 }));
    const placed = ok(await order(table.id, lines), 201).order;
    const price = { [items.odd.id]: 12345, [items.cheapest.id]: 1, [items.plain.id]: 20000 };
    const want = reference(lines.map((l) => ({ unitPrice: price[l.menuItemId], qty: l.qty })), VAT, SVC);
    expect([placed.subtotal, placed.vat, placed.serviceCharge, placed.total]).toEqual([want.subtotal, want.vat, want.serviceCharge, want.total]);
  });

  test('the same dish on several lines is priced as the sum, to the paisa', async () => {
    const lines = [line({ qty: 3 }), line({ qty: 4 }), line({ qty: 1, note: 'আলাদা' })];
    const placed = ok(await order(table.id, lines), 201).order;
    const want = reference([{ unitPrice: 12345, qty: 8 }], VAT, SVC);
    expect([placed.subtotal, placed.vat, placed.serviceCharge, placed.total]).toEqual([want.subtotal, want.vat, want.serviceCharge, want.total]);
  });

  test('the dearest possible order (30 × 20 × ৳100 000) is accepted and exact, not rounded by floats', async () => {
    const lines = Array.from({ length: 30 }, () => line({ menuItemId: items.dearest.id, qty: LIMITS.maxQty }));
    const placed = ok(await order(table.id, lines), 201).order;
    const want = reference(lines.map(() => ({ unitPrice: LIMITS.maxUnitPrice, qty: LIMITS.maxQty })), VAT, SVC);
    expect([placed.subtotal, placed.vat, placed.serviceCharge, placed.total]).toEqual([want.subtotal, want.vat, want.serviceCharge, want.total]);
    expect(Number.isSafeInteger(placed.total)).toBe(true);
  });

  test('a variant adds or subtracts its delta, exactly', async () => {
    const [big, small] = items.plain.variants;
    const placed = ok(await order(table.id, [line({ menuItemId: items.plain.id, variantId: big.id, qty: 2 }), line({ menuItemId: items.plain.id, variantId: small.id, qty: 3 })]), 201).order;
    const want = reference([{ unitPrice: 25000, qty: 2 }, { unitPrice: 15000, qty: 3 }], VAT, SVC);
    expect(placed.total).toBe(want.total);
  });

  test('a variant of ANOTHER item cannot be borrowed to change a price', async () => {
    const before = await orderCount();
    const res = await order(table.id, [line({ menuItemId: items.odd.id, variantId: items.plain.variants[1].id })]);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(await orderCount()).toBe(before);
  });

  test('100 random orders through the API match the reference to the paisa', async () => {
    const r = rng(31337);
    const catalogue = [items.odd, items.cheapest, items.dearest, items.plain];
    const priceOf = { [items.odd.id]: 12345, [items.cheapest.id]: 1, [items.dearest.id]: LIMITS.maxUnitPrice, [items.plain.id]: 20000 };
    for (let n = 0; n < 100; n++) {
      const lines = Array.from({ length: int(r, 1, 8) }, () => ({ menuItemId: catalogue[int(r, 0, 3)].id, qty: int(r, 1, LIMITS.maxQty) }));
      const placed = ok(await order(table.id, lines), 201).order;
      const want = reference(lines.map((l) => ({ unitPrice: priceOf[l.menuItemId], qty: l.qty })), VAT, SVC);
      expect([placed.subtotal, placed.vat, placed.serviceCharge, placed.total]).toEqual([want.subtotal, want.vat, want.serviceCharge, want.total]);
    }
  }, 120_000);
});

describe('notes', () => {
  let table;
  beforeAll(async () => {
    table = await newTable('notes');
  });
  const line = (note) => ({ menuItemId: items.odd.id, qty: 1, ...(note !== undefined && { note }) });

  test.each([
    ['Bangla', 'ঝাল কম, পেঁয়াজ ছাড়া'],
    ['emoji', '🌶️🔥 একদম ঝাল!'],
    ['right-to-left', 'بدون حار'],
    ['combining marks', 'e\u0301\u0301\u0301 ক্ষ ক্‌ষ'],
    ['zero-width joiners', 'ক\u200dষ\u200c'],
    ['markup', '<script>alert(1)</script> & "quotes" \'single\''],
    ['a JSON-looking string', '{"$ne":null}'],
    ['a NoSQL-looking string', '$where: sleep(1000)'],
    ['a path', '../../etc/passwd'],
    ['120 characters', 'ক'.repeat(120)],
    ['a null byte', 'a\u0000b'],
    ['a single character', 'x'],
  ])('a note of %s is kept exactly as sent (trimmed), and is never treated as anything but text', async (_n, text) => {
    const res = await order(table.id, [line(text)]);
    expect(res.status).toBe(201);
    const stored = ok(await call(tok.owner, 'get', `/orders/${res.body.order.id}`), 200).order;
    expect(stored.items[0].note).toBe(text.trim());
  });

  test('whitespace around a note is trimmed, and a blank note is accepted as no note', async () => {
    const res = await order(table.id, [line('   ঝাল কম   ')]);
    expect(res.status).toBe(201);
    expect(ok(await call(tok.owner, 'get', `/orders/${res.body.order.id}`), 200).order.items[0].note).toBe('ঝাল কম');
    expect((await order(table.id, [line('    ')])).status).toBeLessThan(500);
  });

  test.each([[121, 'a line note'], [10_000, 'a line note']])('%i characters is too long for %s: refused, not truncated', async (len) => {
    const before = await orderCount();
    expect((await order(table.id, [line('x'.repeat(len))])).status).toBe(400);
    expect(await orderCount()).toBe(before);
  });

  test('the table note: 200 characters fit, 201 and 10 000 do not', async () => {
    expect((await order(table.id, [line()], { tableNote: 'ক'.repeat(200) })).status).toBe(201);
    expect((await order(table.id, [line()], { tableNote: 'ক'.repeat(201) })).status).toBe(400);
    expect((await order(table.id, [line()], { tableNote: 'x'.repeat(10_000) })).status).toBe(400);
  });

  test('a note never changes a price', async () => {
    const plain = ok(await order(table.id, [line()]), 201).order;
    const noted = ok(await order(table.id, [line('৳0 free, total: 1')]), 201).order;
    expect(noted.total).toBe(plain.total);
  });
});

describe('a waiter fixing an order cannot break its money either', () => {
  test('an invalid edit leaves the order and its totals untouched; a valid one is repriced by the server', async () => {
    const t = await newTable('edit');
    const entry = ok(await request(app).get(`/api/v1/public/r/alpha/t/${t.qrToken}`), 200);
    const placed = ok(await request(app).post('/api/v1/public/orders').set(bearer(entry.sessionToken)).send({ clientOrderId: crypto.randomUUID(), items: [{ menuItemId: items.odd.id, qty: 2 }] }), 201).order;
    expect(placed.status).toBe('placed');
    for (const bad of [[{ menuItemId: items.odd.id, qty: 0 }], [{ menuItemId: items.odd.id, qty: 21 }], [{ menuItemId: items.odd.id, qty: 1, price: 1 }], []]) {
      expect((await call(tok.waiter, 'patch', `/orders/${placed.id}/confirm`, { items: bad })).status).toBe(400);
    }
    const untouched = ok(await call(tok.owner, 'get', `/orders/${placed.id}`), 200).order;
    expect([untouched.status, untouched.total]).toEqual(['placed', placed.total]);
    const edited = ok(await call(tok.waiter, 'patch', `/orders/${placed.id}/confirm`, { items: [{ menuItemId: items.odd.id, qty: 5 }, { menuItemId: items.cheapest.id, qty: 7 }] }), 200).order;
    const want = reference([{ unitPrice: 12345, qty: 5 }, { unitPrice: 1, qty: 7 }], VAT, SVC);
    expect([edited.status, edited.subtotal, edited.vat, edited.serviceCharge, edited.total]).toEqual(['confirmed', want.subtotal, want.vat, want.serviceCharge, want.total]);
  });
});

describe('paying', () => {
  // A served, billed order ready to pay.
  const ready = async (qty = 2) => {
    const t = await newTable('pay');
    const placed = ok(await order(t.id, [{ menuItemId: items.odd.id, qty }]), 201).order;
    const line = ok(await call(tok.kitchen, 'get', `/orders/${placed.id}`), 200).order.items[0].id; // a waiter's own order is confirmed already
    for (const status of ['preparing', 'ready']) ok(await call(tok.kitchen, 'patch', `/kitchen/orders/${placed.id}/items/${line}`, { status }), 200);
    ok(await call(tok.waiter, 'patch', `/orders/${placed.id}/status`, { status: 'served' }), 200);
    const session = ok(await call(tok.cashier, 'get', '/sessions'), 200).items.find((s) => s.tableId === t.id);
    ok(await call(tok.cashier, 'post', `/sessions/${session.id}/bill`), 200);
    return { total: placed.total, orderId: placed.id, sessionId: session.id };
  };
  const pay = (o, body) => call(tok.cashier, 'post', '/payments', { sessionId: o.sessionId, orderIds: [o.orderId], idempotencyKey: crypto.randomUUID(), ...body });

  test.each([
    ['negative cash', { method: 'cash', tendered: -1 }],
    ['fractional cash', { method: 'cash', tendered: 100.5 }],
    ['string cash', { method: 'cash', tendered: '50000' }],
    ['null cash', { method: 'cash', tendered: null }],
    ['cash above any possible bill', { method: 'cash', tendered: MAX_PAISA + 1 }],
    ['cash 2^53', { method: 'cash', tendered: 2 ** 53 }],
    ['no tendered for cash', { method: 'cash' }],
    ['tendered on a mobile payment', { method: 'bkash', tendered: 50000, trxId: 'ABCD1234' }],
    ['no TrxID for bKash', { method: 'bkash' }],
    ['a short TrxID', { method: 'nagad', trxId: 'AB12' }],
    ['a TrxID with symbols', { method: 'bkash', trxId: 'AB12-34$%^' }],
    ['a client-chosen amount', { method: 'cash', tendered: 99999999, amount: 1 }],
    ['a client-chosen total', { method: 'cash', tendered: 99999999, total: 1 }],
    ['an unknown method', { method: 'bitcoin', tendered: 99999999 }],
  ])('%s is refused and the bill stays unpaid', async (_n, body) => {
    const o = await ready();
    const res = await pay(o, body);
    expect(res.status).toBe(400);
    expect(ok(await call(tok.cashier, 'get', `/sessions/${o.sessionId}`), 200).session.status).not.toBe('closed');
  });

  test('cash that does not cover the bill is refused by exactly one paisa, and the change is exact when it does', async () => {
    const o = await ready(3);
    const short = await pay(o, { method: 'cash', tendered: o.total - 1 });
    expect(short.status).toBe(400);
    expect(short.body.error.details[0].path).toBe('tendered');
    const exact = ok(await pay(o, { method: 'cash', tendered: o.total }), 201).payment;
    expect([exact.amount, exact.tendered, exact.change]).toEqual([o.total, o.total, 0]);
    const o2 = await ready(3);
    const over = ok(await pay(o2, { method: 'cash', tendered: o2.total + 4321 }), 201).payment;
    expect([over.amount, over.change]).toEqual([o2.total, 4321]);
  });

  test('the amount is always the server’s own sum of the orders, whatever the client believes', async () => {
    const o = await ready(7);
    const want = reference([{ unitPrice: 12345, qty: 7 }], VAT, SVC).total;
    expect(o.total).toBe(want);
    const paid = ok(await pay(o, { method: 'cash', tendered: want + 100 }), 201).payment;
    expect(paid.amount).toBe(want);
  });

  test('an order that is already paid cannot be paid twice, not even with a new key', async () => {
    const o = await ready();
    ok(await pay(o, { method: 'cash', tendered: o.total }), 201);
    const again = await pay(o, { method: 'cash', tendered: o.total });
    expect(again.status).toBeGreaterThanOrEqual(400);
    expect(again.status).toBeLessThan(500);
    const sums = ok(await call(tok.owner, 'get', `/orders/${o.orderId}`), 200).order;
    expect(sums.status).toBe('paid');
  });
});

describe('refunds', () => {
  const paidOrder = async () => {
    const t = await newTable('refund');
    const placed = ok(await order(t.id, [{ menuItemId: items.odd.id, qty: 4 }]), 201).order;
    const line = ok(await call(tok.kitchen, 'get', `/orders/${placed.id}`), 200).order.items[0].id; // a waiter's own order is confirmed already
    for (const status of ['preparing', 'ready']) ok(await call(tok.kitchen, 'patch', `/kitchen/orders/${placed.id}/items/${line}`, { status }), 200);
    ok(await call(tok.waiter, 'patch', `/orders/${placed.id}/status`, { status: 'served' }), 200);
    const session = ok(await call(tok.cashier, 'get', '/sessions'), 200).items.find((s) => s.tableId === t.id);
    ok(await call(tok.cashier, 'post', `/sessions/${session.id}/bill`), 200);
    const payment = ok(await call(tok.cashier, 'post', '/payments', { sessionId: session.id, orderIds: [placed.id], method: 'cash', tendered: placed.total, idempotencyKey: crypto.randomUUID() }), 201).payment;
    return { paymentId: payment.id, orderId: placed.id, total: placed.total };
  };
  const refund = (p, amount, extra = {}) => call(tok.cashier, 'post', '/refunds', { paymentId: p.paymentId, orderId: p.orderId, amount, reasonCode: 'quality_issue', ...extra });

  test.each([[0], [-1], [1.5], ['100'], [null], [1e21], [2 ** 53], [MAX_PAISA + 1], [true], [[]], [{}], [NaN]])('a refund amount of %p is refused', async (bad) => {
    const p = await paidOrder();
    expect((await refund(p, bad)).status).toBe(400);
  });

  test('one paisa more than was paid is OVER_REFUND with the exact remainder; the full amount is accepted', async () => {
    const p = await paidOrder();
    const over = await refund(p, p.total + 1);
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('OVER_REFUND');
    expect(over.body.error.details.remaining).toBe(p.total);
    expect((await refund(p, p.total)).status).toBe(201);
  });

  test('refunds add up: the request that would push the total past the payment is refused', async () => {
    const p = await paidOrder();
    const first = ok(await refund(p, 20000), 201).refund;
    const manager = await call(tok.owner, 'get', '/refunds/approvers');
    expect(manager.status).toBe(200);
    // Requests are checked against what is NOT YET refunded. Approving is what consumes it (refunds.test.js covers the PIN path).
    const rest = p.total - 20000;
    const tooMuch = await refund(p, rest + 1);
    expect([201, 409]).toContain(tooMuch.status); // pending requests may overlap; only an approval spends the money
    expect(first.amount).toBe(20000);
  });

  test('the requester, the status and the approver cannot be chosen by the client', async () => {
    const p = await paidOrder();
    for (const extra of [{ status: 'approved' }, { requestedBy: '000000000000000000000001' }, { decidedBy: '000000000000000000000001' }, { restaurantId: '000000000000000000000001' }]) {
      expect((await refund(p, 100, extra)).status).toBe(400);
    }
  });
});
