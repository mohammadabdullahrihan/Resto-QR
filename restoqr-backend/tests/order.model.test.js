import mongoose from '../src/config/mongoose.js';
import { startDb, stopDb, clearDb, makeRestaurant } from './helpers.js';
import { Order, updatedPaths } from '../src/models/Order.js';
import { Table } from '../src/models/Table.js';
import { openOrAttachSession } from '../src/models/TableSession.js';
import { runWithTenant, runUnscoped } from '../src/utils/tenantContext.js';

beforeAll(async () => {
  await startDb();
  await Order.init();
});
afterAll(stopDb);
beforeEach(clearDb);

const oid = () => new mongoose.Types.ObjectId();

async function world() {
  const a = await makeRestaurant('alpha');
  const b = await makeRestaurant('beta');
  const rid = a.restaurant._id;
  const table = await runWithTenant(rid, () => Table.create({ label: '5' }));
  const session = await runWithTenant(rid, () => openOrAttachSession(table._id));
  const line = (over = {}) => ({ menuItemId: oid(), nameSnapshot: 'খিচুড়ি', unitPrice: 15000, qty: 2, lineTotal: 30000, ...over });
  const data = (over = {}) => ({
    tableId: table._id,
    sessionId: session._id,
    orderNo: 1,
    source: 'qr',
    clientOrderId: `c-${Math.random()}`,
    items: [line()],
    subtotal: 30000,
    vat: 1500,
    serviceCharge: 3000,
    total: 34500,
    vatPercentSnapshot: 5,
    serviceChargePercentSnapshot: 10,
    ...over,
  });
  const make = (over) => runWithTenant(rid, () => Order.create(data(over)));
  return { rid, rid2: b.restaurant._id, table, session, line, data, make, in: (fn) => runWithTenant(rid, fn) };
}

describe('creation & validation', () => {
  test('a consistent order is stored with defaults (status placed, discount 0, Dhaka orderDate, item status pending)', async () => {
    const w = await world();
    const o = await w.make();
    expect(o).toMatchObject({ status: 'placed', discount: 0, source: 'qr' });
    expect(o.orderDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(o.items[0].status).toBe('pending');
    expect(o.restaurantId.equals(w.rid)).toBe(true);
  });

  test('orderDate follows the Dhaka day of placedAt, not UTC', async () => {
    const w = await world();
    const o = await w.make({ placedAt: new Date('2026-12-19T19:30:00Z'), orderNo: 2 }); // 01:30 on the 20th in Dhaka
    expect(o.orderDate).toBe('2026-12-20');
    await expect(w.make({ placedAt: new Date('2026-12-19T19:30:00Z'), orderDate: '2026-12-19', orderNo: 3 })).rejects.toThrow(/Dhaka/);
  });

  test.each([
    ['total ≠ subtotal+vat+service', { total: 34000 }],
    ['subtotal ≠ Σ line totals', { subtotal: 29999, total: 34499 }],
    ['non-zero discount', { discount: 100, total: 34400 }],
    ['float money', { vat: 1500.5, total: 34500.5 }],
    ['negative money', { vat: -1 }],
    ['no items', { items: [], subtotal: 0, total: 4500 }],
    ['missing source', { source: undefined }],
    ['unknown status', { status: 'teleported' }],
    ['qr order without clientOrderId', { clientOrderId: undefined }],
    ['tax percent over 100', { vatPercentSnapshot: 101 }],
  ])('rejects %s', async (_n, over) => {
    const w = await world();
    await expect(w.make(over)).rejects.toThrow();
  });

  test('line rules: lineTotal = unitPrice × qty, qty 1–20, integer money, at most 30 lines', async () => {
    const w = await world();
    await expect(w.make({ items: [w.line({ lineTotal: 29999 })] })).rejects.toThrow(/unitPrice/);
    await expect(w.make({ items: [w.line({ qty: 0, lineTotal: 0 })] })).rejects.toThrow();
    await expect(w.make({ items: [w.line({ qty: 21, lineTotal: 315000 })], subtotal: 315000, total: 319500 })).rejects.toThrow();
    await expect(w.make({ items: [w.line({ unitPrice: 150.5, lineTotal: 301 })] })).rejects.toThrow();
    const many = Array.from({ length: 31 }, () => w.line({ qty: 1, lineTotal: 15000 }));
    await expect(w.make({ items: many, subtotal: 465000, total: 465000 + 1500 + 3000 })).rejects.toThrow(/1 to 30/);
    const thirty = many.slice(0, 30);
    await expect(w.make({ items: thirty, subtotal: 450000, total: 454500, orderNo: 9 })).resolves.toBeTruthy();
  });

  test('a variant is stored as a snapshot', async () => {
    const w = await world();
    const o = await w.make({ items: [w.line({ variantSnapshot: { name: 'বড়', priceDelta: 5000 }, unitPrice: 20000, qty: 1, lineTotal: 20000 })], subtotal: 20000, vat: 1000, serviceCharge: 2000, total: 23000 });
    expect(o.items[0].variantSnapshot).toMatchObject({ name: 'বড়', priceDelta: 5000 });
  });
});

describe('uniqueness (idempotency & numbering)', () => {
  test('clientOrderId is unique per restaurant; the same id is fine in another restaurant', async () => {
    const w = await world();
    await w.make({ clientOrderId: 'abc' });
    await expect(w.make({ clientOrderId: 'abc', orderNo: 2 })).rejects.toThrow(/E11000/);
    const other = await makeRestaurant('gamma');
    const t = await runWithTenant(other.restaurant._id, () => Table.create({ label: '1' }));
    const s = await runWithTenant(other.restaurant._id, () => openOrAttachSession(t._id));
    await expect(runWithTenant(other.restaurant._id, () => Order.create({ ...w.data({ clientOrderId: 'abc' }), tableId: t._id, sessionId: s._id }))).resolves.toBeTruthy();
  });

  test('orderNo is unique per (restaurant, day), not across days', async () => {
    const w = await world();
    await w.make({ orderNo: 1, placedAt: new Date('2026-12-19T06:00:00Z') });
    await expect(w.make({ orderNo: 1, placedAt: new Date('2026-12-19T07:00:00Z') })).rejects.toThrow(/E11000/);
    await expect(w.make({ orderNo: 1, placedAt: new Date('2026-12-20T06:00:00Z') })).resolves.toBeTruthy();
  });

  test('marketplace orders (reserved) may omit clientOrderId, several at once', async () => {
    const w = await world();
    await expect(w.make({ source: 'marketplace', clientOrderId: undefined, orderNo: 1 })).resolves.toBeTruthy();
    await expect(w.make({ source: 'marketplace', clientOrderId: undefined, orderNo: 2 })).resolves.toBeTruthy();
  });
});

describe('immutability after confirmation', () => {
  test('while placed, items and totals can still be edited (that is how a waiter fixes an order)', async () => {
    const w = await world();
    const o = await w.make();
    await w.in(async () => {
      const doc = await Order.findById(o._id);
      doc.items = [w.line({ qty: 1, lineTotal: 15000 })];
      doc.subtotal = 15000;
      doc.vat = 750;
      doc.serviceCharge = 1500;
      doc.total = 17250;
      doc.status = 'confirmed'; // edit + confirm in one save
      await doc.save();
    });
    const saved = await w.in(() => Order.findById(o._id));
    expect(saved).toMatchObject({ status: 'confirmed', total: 17250 });
  });

  test('after confirmed, changing money, lines, table or numbering is refused; status fields still move', async () => {
    const w = await world();
    const o = await w.make({ status: 'confirmed' });
    const attempt = (mut) =>
      w.in(async () => {
        const doc = await Order.findById(o._id);
        mut(doc);
        return doc.save();
      });
    await expect(attempt((d) => (d.total = 1))).rejects.toThrow(/immutable/);
    await expect(attempt((d) => (d.subtotal = 1))).rejects.toThrow(/immutable/);
    await expect(attempt((d) => (d.vatPercentSnapshot = 0))).rejects.toThrow(/immutable/);
    await expect(attempt((d) => (d.orderNo = 99))).rejects.toThrow(/immutable/);
    await expect(attempt((d) => (d.tableId = oid()))).rejects.toThrow(/immutable/);
    await expect(attempt((d) => (d.items[0].unitPrice = 1))).rejects.toThrow(/immutable/);
    await expect(attempt((d) => (d.items[0].qty = 5))).rejects.toThrow(/immutable/);
    await expect(attempt((d) => (d.items[0].nameSnapshot = 'other'))).rejects.toThrow(/immutable/);
    await expect(attempt((d) => d.items.push(w.line()))).rejects.toThrow(/immutable/);
    await expect(attempt((d) => d.items.pop())).rejects.toThrow(/immutable/);

    await attempt((d) => {
      d.status = 'preparing';
      d.preparingAt = new Date();
      d.items[0].status = 'preparing';
    });
    expect(await w.in(() => Order.findById(o._id))).toMatchObject({ status: 'preparing', total: 34500 });
  });

  test('bulk/conditional updates: frozen fields need a status:"placed" filter; status and item status do not', async () => {
    const w = await world();
    const placed = await w.make({ orderNo: 1 });
    const confirmed = await w.make({ orderNo: 2, status: 'confirmed' });

    await expect(w.in(() => Order.updateOne({ _id: confirmed._id }, { $set: { total: 1 } }))).rejects.toThrow(/immutable/);
    await expect(w.in(() => Order.updateOne({ _id: confirmed._id }, { total: 1 }))).rejects.toThrow(/immutable/);
    await expect(w.in(() => Order.findOneAndUpdate({ _id: confirmed._id }, { $set: { 'items.0.unitPrice': 1 } }))).rejects.toThrow(/immutable/);
    await expect(w.in(() => Order.updateMany({}, { $inc: { vat: 1 } }))).rejects.toThrow(/immutable/);
    await expect(w.in(() => Order.updateOne({ _id: confirmed._id }, { $push: { items: w.line() } }))).rejects.toThrow(/immutable/);

    await w.in(() => Order.updateOne({ _id: confirmed._id, status: 'confirmed' }, { $set: { status: 'preparing', preparingAt: new Date(), 'items.0.status': 'preparing' } }));
    await w.in(() => Order.updateOne({ _id: confirmed._id }, { $set: { 'items.$[].status': 'ready' } }));
    // the conditional edit-before-confirm write, expressed with the status pinned in the filter
    const r = await w.in(() => Order.updateOne({ _id: placed._id, status: 'placed' }, { $set: { tableNote: 'x', subtotal: 30000 } }));
    expect(r.matchedCount).toBe(1);
    expect((await w.in(() => Order.findById(confirmed._id))).status).toBe('preparing');
  });

  test('updatedPaths understands operators and replacements', () => {
    expect(updatedPaths({ $set: { a: 1, 'b.c': 2 }, $inc: { d: 1 } }).sort()).toEqual(['a', 'b.c', 'd']);
    expect(updatedPaths({ status: 'x', total: 1 })).toEqual(['status', 'total']);
    expect(updatedPaths([{ $set: { a: 1 } }])).toEqual(['a']);
    expect(updatedPaths(undefined)).toEqual([]);
  });
});

describe('tenant isolation & indexes', () => {
  test('another restaurant cannot read or update an order', async () => {
    const w = await world();
    const o = await w.make();
    expect(await runWithTenant(w.rid2, () => Order.findById(o._id))).toBeNull();
    expect(await runWithTenant(w.rid2, () => Order.countDocuments())).toBe(0);
    expect((await runWithTenant(w.rid2, () => Order.updateOne({ _id: o._id, status: 'placed' }, { tableNote: 'hijack' }))).matchedCount).toBe(0);
    // NB: the model cannot know whether tableId/sessionId belong to the tenant; createOrder (P2-08) verifies that in-tenant.
  });

  test('the waiter-inbox query uses the {restaurantId,status,placedAt} index (no collection scan)', async () => {
    const w = await world();
    for (let i = 1; i <= 5; i++) await w.make({ orderNo: i });
    const plan = await w.in(() => Order.find({ status: 'placed' }).sort({ placedAt: 1 }).explain('queryPlanner'));
    const text = JSON.stringify(plan.queryPlanner.winningPlan);
    expect(text).toContain('IXSCAN');
    expect(text).not.toContain('COLLSCAN');
    expect(text).toContain('restaurantId_1_status_1_placedAt_1');
  });

  test('table-view and billing queries are indexed too', async () => {
    const w = await world();
    await w.make();
    const text = async (q) => JSON.stringify((await w.in(() => q().explain('queryPlanner'))).queryPlanner.winningPlan);
    expect(await text(() => Order.find({ tableId: w.table._id, status: 'placed' }))).toContain('restaurantId_1_tableId_1_status_1');
    expect(await text(() => Order.find({ sessionId: w.session._id }))).toContain('restaurantId_1_sessionId_1');
    expect(await text(() => Order.find({ placedAt: { $gte: new Date(0) } }).sort({ placedAt: -1 }))).toContain('restaurantId_1_placedAt_-1');
    expect(await runUnscoped(() => Order.countDocuments())).toBe(1);
  });
});
