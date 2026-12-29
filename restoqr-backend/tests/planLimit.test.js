import http from 'node:http';
import crypto from 'node:crypto';
import { createOrder } from '../src/modules/orders/createOrder.js';
import { getOwnSubscription } from '../src/modules/subscription/subscription.service.js';
import { FREE_PLAN_MONTHLY_ORDERS, monthStartOf } from '../src/utils/planLimits.js';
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
import { dhakaDate } from '../src/utils/time.js';

// D85: a free restaurant takes at most FREE_PLAN_MONTHLY_ORDERS orders per Dhaka calendar month; a paid one has no limit.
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

const uuid = () => crypto.randomUUID();
const fails = (p) => p.then(() => null, (e) => e);

async function world(plan = 'free') {
  const w = await makeRestaurant('alpha');
  const rid = w.restaurant._id;
  await runUnscoped(() => Restaurant.updateOne({ _id: rid }, { plan }));
  const run = (fn) => runWithTenant(rid, fn);
  const cat = await run(() => Category.create({ nameBn: 'ভাত' }));
  const dal = await run(() => MenuItem.create({ categoryId: cat._id, nameBn: 'ডাল', price: 3300 }));
  const table = await run(() => Table.create({ label: '৫' }));
  const place = (over = {}) => run(() => createOrder({ source: 'qr', tableId: table._id, clientOrderId: uuid(), items: [{ menuItemId: String(dal._id), qty: 1 }], ...over }));
  // Fill the month up to `count` orders by copying one real order with new numbers (raw insert: the validators are not what is under test).
  const fill = async (count, over = {}) => {
    const { order } = await place();
    const base = order.toObject();
    const docs = Array.from({ length: count - 1 }, (_, n) => {
      const rest = { ...base };
      delete rest._id; // a fresh id and order number per copy
      delete rest.clientOrderId;
      return { ...rest, ...over, orderNo: 1000 + n, _id: new (order._id.constructor)() };
    });
    if (docs.length) await Order.collection.insertMany(docs);
  };
  return { rid, run, place, fill };
}

describe('free plan monthly order limit', () => {
  test('monthStartOf is the first day of the Dhaka month', () => {
    expect(monthStartOf(new Date('2026-12-28T10:00:00Z'))).toBe('2026-12-01');
    expect(monthStartOf(new Date('2026-12-31T19:00:00Z'))).toBe('2027-01-01'); // already 1 January in Dhaka
  });

  test('the order that reaches the limit still works; the next one is 409 PLAN_LIMIT', async () => {
    const w = await world();
    await w.fill(FREE_PLAN_MONTHLY_ORDERS - 1);
    const last = await w.place();
    expect(last.order.status).toBe('placed');
    expect(await fails(w.place())).toMatchObject({ status: 409, code: 'PLAN_LIMIT' });
    expect(await w.run(() => Order.countDocuments())).toBe(FREE_PLAN_MONTHLY_ORDERS);
  });

  test('rejected and cancelled orders do not count', async () => {
    const w = await world();
    await w.fill(FREE_PLAN_MONTHLY_ORDERS, { status: 'cancelled' });
    expect((await w.place()).order.status).toBe('placed');
  });

  test("last month's orders do not count", async () => {
    const w = await world();
    await w.fill(FREE_PLAN_MONTHLY_ORDERS, { orderDate: '2020-01-15' });
    expect((await w.place()).order.status).toBe('placed');
  });

  test('a paid plan has no limit', async () => {
    const w = await world('qr_basic');
    await w.fill(FREE_PLAN_MONTHLY_ORDERS + 5);
    expect((await w.place()).order.status).toBe('placed');
  });

  test('a replayed order is answered even when the limit is reached', async () => {
    const w = await world();
    const clientOrderId = uuid();
    const first = await w.place({ clientOrderId });
    await w.fill(FREE_PLAN_MONTHLY_ORDERS);
    const again = await w.place({ clientOrderId });
    expect(again.replayed).toBe(true);
    expect(String(again.order._id)).toBe(String(first.order._id));
  });

  test("another restaurant's orders do not count against this one", async () => {
    const w = await world();
    const other = await makeRestaurant('beta');
    await runUnscoped(() => Restaurant.updateOne({ _id: other.restaurant._id }, { plan: 'free' }));
    const run = (fn) => runWithTenant(other.restaurant._id, fn);
    const cat = await run(() => Category.create({ nameBn: 'ভাত' }));
    const item = await run(() => MenuItem.create({ categoryId: cat._id, nameBn: 'ডাল', price: 3300 }));
    const table = await run(() => Table.create({ label: '১' }));
    await run(() => createOrder({ source: 'qr', tableId: table._id, clientOrderId: uuid(), items: [{ menuItemId: String(item._id), qty: 1 }] }));
    await w.fill(FREE_PLAN_MONTHLY_ORDERS - 1);
    expect((await w.place()).order.status).toBe('placed');
  });
});

describe('usage on the subscription summary', () => {
  test('a free restaurant sees how many orders it has used; a paid one sees null', async () => {
    const w = await world();
    await w.fill(3);
    const free = await w.run(() => getOwnSubscription({ id: String(w.rid) }));
    expect(free.usage).toEqual({ orders: 3, limit: FREE_PLAN_MONTHLY_ORDERS });
    await runUnscoped(() => Restaurant.updateOne({ _id: w.rid }, { plan: 'qr_basic' }));
    const paid = await w.run(() => getOwnSubscription({ id: String(w.rid) }));
    expect(paid.usage).toBeNull();
  });

  test('today in Dhaka is in the counted month', () => {
    expect(monthStartOf() <= dhakaDate()).toBe(true);
  });
});
