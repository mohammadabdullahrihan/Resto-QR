import http from 'node:http';
import crypto from 'node:crypto';
import { jest } from '@jest/globals';
import { createOrder } from '../src/modules/orders/createOrder.js';
import { initSockets, getIo } from '../src/sockets/index.js';
import { startDb, stopDb, clearDb, makeRestaurant } from './helpers.js';
import { Order } from '../src/models/Order.js';
import { Category } from '../src/models/Category.js';
import { MenuItem } from '../src/models/MenuItem.js';
import { Table } from '../src/models/Table.js';
import { TableSession } from '../src/models/TableSession.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { Counter } from '../src/models/Counter.js';
import { runWithTenant, runUnscoped } from '../src/utils/tenantContext.js';

beforeAll(async () => {
  await startDb();
  await Promise.all([Order.init(), Counter.init(), TableSession.init()]);
  initSockets(http.createServer());
});
afterAll(async () => {
  getIo()?.close();
  await stopDb();
});
beforeEach(clearDb);
afterEach(() => jest.restoreAllMocks());

const uuid = () => crypto.randomUUID();
const fails = (p) => p.then(() => null, (e) => e);

async function world(slug = 'alpha', restaurantOver = {}) {
  const w = await makeRestaurant(slug);
  const rid = w.restaurant._id;
  await runUnscoped(() => Restaurant.updateOne({ _id: rid }, { vatPercent: 5, serviceChargePercent: 10, ...restaurantOver }));
  const run = (fn) => runWithTenant(rid, fn);
  const cat = await run(() => Category.create({ nameBn: 'ভাত' }));
  const item = (over = {}) => run(() => MenuItem.create({ categoryId: cat._id, nameBn: 'খিচুড়ি', price: 15000, ...over }));
  const khichuri = await item({ variants: [{ name: 'বড়', priceDelta: 5000 }] });
  const dal = await item({ nameBn: 'ডাল', price: 3300 });
  const table = await run(() => Table.create({ label: '৫' }));
  const place = (over = {}) =>
    run(() => createOrder({ source: 'qr', tableId: table._id, clientOrderId: uuid(), items: [{ menuItemId: String(khichuri._id), qty: 2 }], ...over }));
  return { rid, run, cat, item, khichuri, dal, table, place };
}

describe('happy path', () => {
  test('prices, names and totals come from the menu; the order is numbered, placed and attached to a session', async () => {
    const w = await world();
    const { order, replayed } = await w.place({
      items: [
        { menuItemId: String(w.khichuri._id), qty: 2 }, // 2 × 150.00
        { menuItemId: String(w.khichuri._id), variantId: String(w.khichuri.variants[0]._id), qty: 1, note: 'ঝাল কম' }, // 1 × 200.00
        { menuItemId: String(w.dal._id), qty: 3 }, // 3 × 33.00
      ],
      tableNote: 'জানালার পাশে',
    });
    expect(replayed).toBe(false);
    expect(order).toMatchObject({ status: 'placed', source: 'qr', orderNo: 1, tableNote: 'জানালার পাশে', discount: 0, vatPercentSnapshot: 5, serviceChargePercentSnapshot: 10 });
    expect(order.items.map((i) => [i.nameSnapshot, i.unitPrice, i.qty, i.lineTotal])).toEqual([
      ['খিচুড়ি', 15000, 2, 30000],
      ['খিচুড়ি', 20000, 1, 20000],
      ['ডাল', 3300, 3, 9900],
    ]);
    expect(order.items[1]).toMatchObject({ variantSnapshot: { name: 'বড়', priceDelta: 5000 }, note: 'ঝাল কম' });
    // subtotal 59,900; VAT 5% = 2,995; service 10% = 5,990
    expect([order.subtotal, order.vat, order.serviceCharge, order.total]).toEqual([59900, 2995, 5990, 68885]);

    const session = await w.run(() => TableSession.findById(order.sessionId));
    expect(session).toMatchObject({ status: 'open', isOpen: true });
    expect(session.orderIds.map(String)).toEqual([String(order._id)]);
  });

  test('half-up rounding on the tax lines (৳0.01 edge)', async () => {
    const w = await world('alpha', { vatPercent: 7.5, serviceChargePercent: 0 });
    const cheap = await w.item({ nameBn: 'চা', price: 1001 });
    const { order } = await w.place({ items: [{ menuItemId: String(cheap._id), qty: 1 }] });
    expect(order.vat).toBe(75); // 1001 × 7.5% = 75.075 → 75
    expect(order.total).toBe(1076);
  });

  test('consecutive orders share the session and get 1, 2, 3', async () => {
    const w = await world();
    const a = await w.place();
    const b = await w.place();
    const c = await w.place();
    expect([a, b, c].map((r) => r.order.orderNo)).toEqual([1, 2, 3]);
    expect(new Set([a, b, c].map((r) => String(r.order.sessionId))).size).toBe(1);
    expect((await w.run(() => TableSession.findById(a.order.sessionId))).orderIds).toHaveLength(3);
  });
});

describe('never trust the client', () => {
  test('client-supplied prices, names, totals, status and tenant are ignored', async () => {
    const w = await world();
    const { order } = await w.place({
      items: [{ menuItemId: String(w.khichuri._id), qty: 1, unitPrice: 1, price: 1, nameSnapshot: 'FREE FOOD', lineTotal: 1 }],
      status: 'served',
      total: 1,
      restaurantId: '64b7f0c2a1b2c3d4e5f60718',
    });
    expect(order.items[0]).toMatchObject({ unitPrice: 15000, nameSnapshot: 'খিচুড়ি', lineTotal: 15000 });
    expect(order.status).toBe('placed');
    expect(order.total).toBe(17250);
    expect(String(order.restaurantId)).toBe(String(w.rid));
  });

  test('later menu edits never change an existing order', async () => {
    const w = await world();
    const { order } = await w.place();
    await w.run(() => MenuItem.updateOne({ _id: w.khichuri._id }, { price: 99999, nameBn: 'নতুন' }));
    const stored = await w.run(() => Order.findById(order._id));
    expect(stored.items[0]).toMatchObject({ unitPrice: 15000, nameSnapshot: 'খিচুড়ি' });
  });
});

describe('idempotency', () => {
  test('replaying a clientOrderId returns the original and creates nothing (no second event either)', async () => {
    const w = await world();
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    const id = uuid();
    const first = await w.place({ clientOrderId: id });
    const calls = spy.mock.calls.length;
    const second = await w.place({ clientOrderId: id, items: [{ menuItemId: String(w.dal._id), qty: 9 }] }); // different body, same id
    expect(second.replayed).toBe(true);
    expect(String(second.order._id)).toBe(String(first.order._id));
    expect(second.order.total).toBe(first.order.total);
    expect(await w.run(() => Order.countDocuments())).toBe(1);
    expect(spy.mock.calls.length).toBe(calls);
    expect((await w.run(() => Counter.findOne({ key: /^order:/ }))).seq).toBe(1);
  });

  test('10 simultaneous submissions of the same clientOrderId create exactly one order', async () => {
    const w = await world();
    const id = uuid();
    const results = await Promise.all(Array.from({ length: 10 }, () => w.place({ clientOrderId: id })));
    expect(new Set(results.map((r) => String(r.order._id))).size).toBe(1);
    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(await w.run(() => Order.countDocuments())).toBe(1);
  });

  test('the same id from another table or source is a conflict, not a replay', async () => {
    const w = await world();
    const id = uuid();
    await w.place({ clientOrderId: id });
    const other = await w.run(() => Table.create({ label: '9' }));
    expect(await fails(w.place({ clientOrderId: id, tableId: other._id }))).toMatchObject({ status: 409, code: 'DUPLICATE' });
    expect(await fails(w.place({ clientOrderId: id, source: 'waiter' }))).toMatchObject({ status: 409, code: 'DUPLICATE' });
  });

  test('the same clientOrderId in another restaurant is an independent order', async () => {
    const a = await world('alpha');
    const b = await world('beta');
    const id = uuid();
    const [ra, rb] = await Promise.all([a.place({ clientOrderId: id }), b.place({ clientOrderId: id })]);
    expect(ra.replayed).toBe(false);
    expect(rb.replayed).toBe(false);
    expect(String(ra.order._id)).not.toBe(String(rb.order._id));
  });
});

describe('numbering under load', () => {
  test('20 parallel distinct orders get unique consecutive numbers and one shared session', async () => {
    const w = await world();
    const results = await Promise.all(Array.from({ length: 20 }, () => w.place()));
    expect(results.map((r) => r.order.orderNo).sort((x, y) => x - y)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(new Set(results.map((r) => String(r.order.sessionId))).size).toBe(1);
    expect(await w.run(() => TableSession.countDocuments({ isOpen: true }))).toBe(1);
    expect((await w.run(() => TableSession.findOne())).orderIds).toHaveLength(20);
  });

  test('a failed creation rolls the order number back (no gaps)', async () => {
    const w = await world();
    jest.spyOn(Order, 'create').mockRejectedValueOnce(new Error('boom'));
    expect(await fails(w.place())).toMatchObject({ message: 'boom' });
    const { order } = await w.place();
    expect(order.orderNo).toBe(1);
    expect(await w.run(() => TableSession.findOne())).toMatchObject({ orderIds: [order._id] });
  });
});

describe('preconditions', () => {
  test('ordering disabled → 409 ORDERS_DISABLED for QR and waiter alike', async () => {
    const w = await world('alpha', { 'settings.ordersEnabled': false });
    expect(await fails(w.place())).toMatchObject({ status: 409, code: 'ORDERS_DISABLED' });
    expect(await fails(w.place({ source: 'waiter' }))).toMatchObject({ code: 'ORDERS_DISABLED' });
    expect(await w.run(() => Order.countDocuments())).toBe(0);
  });

  test('suspended restaurant → 403', async () => {
    const w = await world('alpha', { subscriptionStatus: 'suspended' });
    expect(await fails(w.place())).toMatchObject({ status: 403, code: 'ACCOUNT_SUSPENDED' });
  });

  test('inactive, unknown and other-restaurant tables → 404', async () => {
    const w = await world();
    const b = await world('beta');
    await w.run(() => Table.updateOne({ _id: w.table._id }, { isActive: false }));
    expect(await fails(w.place())).toMatchObject({ status: 404 });
    expect(await fails(w.place({ tableId: b.table._id }))).toMatchObject({ status: 404 });
    expect(await fails(w.place({ tableId: '64b7f0c2a1b2c3d4e5f60718' }))).toMatchObject({ status: 404 });
  });

  test('another restaurant\'s or unknown menu item → 404 (nothing is created)', async () => {
    const w = await world();
    const b = await world('beta');
    expect(await fails(w.place({ items: [{ menuItemId: String(b.khichuri._id), qty: 1 }] }))).toMatchObject({ status: 404 });
    expect(await fails(w.place({ items: [{ menuItemId: '64b7f0c2a1b2c3d4e5f60718', qty: 1 }] }))).toMatchObject({ status: 404 });
    expect(await fails(w.place({ items: [{ menuItemId: String(w.khichuri._id), qty: 1 }, { menuItemId: String(b.dal._id), qty: 1 }] }))).toMatchObject({ status: 404 });
    expect(await w.run(() => Order.countDocuments())).toBe(0);
  });

  test('sold-out or hidden items → 409 ITEM_UNAVAILABLE listing exactly those ids', async () => {
    const w = await world();
    const soldOut = await w.item({ nameBn: 'শেষ', isAvailable: false });
    const hidden = await w.item({ nameBn: 'লুকানো', isActive: false });
    const err = await fails(
      w.place({ items: [{ menuItemId: String(w.dal._id), qty: 1 }, { menuItemId: String(soldOut._id), qty: 1 }, { menuItemId: String(hidden._id), qty: 1 }] }),
    );
    expect(err).toMatchObject({ status: 409, code: 'ITEM_UNAVAILABLE' });
    expect(err.details.itemIds.sort()).toEqual([String(soldOut._id), String(hidden._id)].sort());
    expect(await w.run(() => Order.countDocuments())).toBe(0);
  });

  test('a variant that does not belong to the item → 400', async () => {
    const w = await world();
    const err = await fails(w.place({ items: [{ menuItemId: String(w.dal._id), variantId: String(w.khichuri.variants[0]._id), qty: 1 }] }));
    expect(err).toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
    expect(err.details[0].path).toBe('items.0.variantId');
  });

  test.each([
    ['no lines', []],
    ['31 lines', Array.from({ length: 31 }, () => ({ qty: 1 }))],
    ['qty 0', [{ qty: 0 }]],
    ['qty 21', [{ qty: 21 }]],
    ['fractional qty', [{ qty: 1.5 }]],
  ])('out-of-range input (%s) → 400', async (_n, lines) => {
    const w = await world();
    const items = lines.map((l) => ({ menuItemId: String(w.dal._id), ...l }));
    expect(await fails(w.place({ items }))).toMatchObject({ status: 400 });
  });

  test('the maximum is accepted: 30 lines of qty 20', async () => {
    const w = await world();
    const items = Array.from({ length: 30 }, () => ({ menuItemId: String(w.dal._id), qty: 20 }));
    const { order } = await w.place({ items });
    expect(order.items).toHaveLength(30);
    expect(order.subtotal).toBe(30 * 20 * 3300);
  });
});

describe('confirmation modes & events', () => {
  test('QR order waits for a waiter; order:new goes to the waiters room only', async () => {
    const w = await world();
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    const { order } = await w.place();
    expect(order).toMatchObject({ status: 'placed' });
    expect(order.confirmedAt).toBeUndefined();
    const sent = spy.mock.calls.map(([p, o]) => [p.data[0], [...o.rooms][0]]);
    expect(sent).toEqual([['order:new', `r:${w.rid}:waiters`]]);
    const payload = spy.mock.calls[0][0].data[1];
    expect(payload).toMatchObject({ orderNo: 1, tableLabel: '৫', itemCount: 2, total: 34500 });
    expect(JSON.stringify(payload)).not.toMatch(/restaurantId|clientOrderId|unitPrice/);
  });

  test('requireWaiterConfirm=false auto-confirms and tells the kitchen and the table as well', async () => {
    const w = await world('alpha', { 'settings.requireWaiterConfirm': false });
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    const { order } = await w.place();
    expect(order.status).toBe('confirmed');
    expect(order.confirmedAt).toBeInstanceOf(Date);
    expect(order.confirmedBy).toBeUndefined();
    const rooms = spy.mock.calls.map(([p, o]) => `${p.data[0]}@${[...o.rooms][0].split(':').slice(2).join(':')}`);
    expect(rooms).toEqual(['order:new@waiters', 'order:confirmed@kitchen', `order:confirmed@table:${w.table._id}`]);
  });

  test('a waiter order is confirmed immediately by that waiter, with no order:new', async () => {
    const w = await world();
    const waiterId = String(new (await import('mongoose')).default.Types.ObjectId());
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    const { order } = await w.place({ source: 'waiter', actorId: waiterId });
    expect(order).toMatchObject({ status: 'confirmed', source: 'waiter' });
    expect(String(order.confirmedBy)).toBe(waiterId);
    expect(spy.mock.calls.map(([p]) => p.data[0])).toEqual(['order:confirmed', 'order:confirmed']);
    const kitchen = spy.mock.calls[0][0].data[1];
    expect(kitchen.items[0]).toEqual({ id: expect.any(String), name: 'খিচুড়ি', variant: null, qty: 2, note: null });
    expect(JSON.stringify(kitchen)).not.toMatch(/price|total/i); // the kitchen display never needs money
  });

  test('a failing socket emit never fails the order', async () => {
    const w = await world();
    jest.spyOn(getIo().of('/').adapter, 'broadcast').mockImplementation(() => {
      throw new Error('socket down');
    });
    const { order } = await w.place();
    expect(order.status).toBe('placed');
  });
});

describe('tenant isolation', () => {
  test('orders land in the caller\'s restaurant and are invisible to others', async () => {
    const a = await world('alpha');
    const b = await world('beta');
    const { order } = await a.place();
    expect(String(order.restaurantId)).toBe(String(a.rid));
    expect(await b.run(() => Order.findById(order._id))).toBeNull();
    expect(await b.run(() => TableSession.findById(order.sessionId))).toBeNull();
    expect(await b.run(() => Counter.countDocuments())).toBe(0);
  });

  test('without a tenant context it fails closed', async () => {
    const w = await world();
    const err = await fails(createOrder({ source: 'qr', tableId: w.table._id, clientOrderId: uuid(), items: [{ menuItemId: String(w.dal._id), qty: 1 }] }));
    expect(err).toBeTruthy();
    expect(await runUnscoped(() => Order.countDocuments())).toBe(0);
  });
});

describe('a table closed by a payment while an order is being placed', () => {
  // Close the session straight after openOrAttachSession hands it out: exactly the window the race lives in.
  const closeRightAfterOpening = (times) => {
    const real = TableSession.findOneAndUpdate.bind(TableSession);
    let left = times;
    jest.spyOn(TableSession, 'findOneAndUpdate').mockImplementation(async (...args) => {
      const session = await real(...args);
      if (left-- > 0 && session) await TableSession.collection.updateOne({ _id: session._id }, { $set: { status: 'closed', isOpen: false, closedAt: new Date() } });
      return session;
    });
  };

  test('the order goes to a fresh session, never into the closed one', async () => {
    const w = await world();
    const first = await w.place();
    await TableSession.collection.updateOne({ _id: first.order.sessionId }, { $set: { status: 'closed', isOpen: false, closedAt: new Date() } });
    closeRightAfterOpening(1);
    const second = await w.place();
    expect(String(second.order.sessionId)).not.toBe(String(first.order.sessionId));
    const old = await w.run(() => TableSession.findById(first.order.sessionId));
    expect(old.orderIds.map(String)).toEqual([String(first.order._id)]); // nothing slipped into the closed session
    const fresh = await w.run(() => TableSession.findById(second.order.sessionId));
    expect(fresh).toMatchObject({ isOpen: true, status: 'open' });
    expect(fresh.orderIds.map(String)).toEqual([String(second.order._id)]);
    expect(await w.run(() => Order.countDocuments())).toBe(2); // no orphan from the rolled-back attempt
  });

  test('if the table keeps closing under it, the order is refused cleanly and nothing is left behind', async () => {
    const w = await world();
    closeRightAfterOpening(10);
    const err = await fails(w.place());
    expect(err).toMatchObject({ status: 409 });
    expect(await w.run(() => Order.countDocuments())).toBe(0);
    expect(await w.run(() => Counter.countDocuments())).toBe(0); // the order number was rolled back too
  });
});
