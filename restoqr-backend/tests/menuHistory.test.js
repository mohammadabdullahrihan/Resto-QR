import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb } from './helpers.js';
import { createFlow, PRICES } from './flowHelpers.js';

// P4-09: the menu changes all day; orders that already exist must not. Prices, names, variants, availability and
// deletion are all changed AFTER an order was placed, confirmed and paid, and every order, bill, payment and report
// must read exactly as it did. And the customer who loaded the menu before a dish sold out is told which one.
const app = createApp();
let f;

beforeAll(async () => {
  await startDb();
  await clearDb();
  f = await createFlow(app, 'menu');
}, 120_000);
afterAll(stopDb);

const edit = (id, body) => f.call(f.tok.owner, 'patch', `/menu/items/${id}`, body);
const unavailableIds = (res) => res.body.error?.details?.itemIds ?? [];
const snapshotOf = (o) => ({ items: o.items.map((i) => ({ name: i.name, unitPrice: i.unitPrice, qty: i.qty, lineTotal: i.lineTotal, variant: i.variant })), subtotal: o.subtotal, vat: o.vat, serviceCharge: o.serviceCharge, total: o.total, vatPercent: o.vatPercent, serviceChargePercent: o.serviceChargePercent });

describe('changing the menu never rewrites an order that exists', () => {
  test('price, name, variant delta, sold-out, hidden and rates all change AFTER the order, and the order reads the same', async () => {
    const dish = f.ok(
      await f.call(f.tok.owner, 'post', '/menu/items', { categoryId: f.category.id, nameBn: 'পুরনো নাম', price: 15000, variants: [{ name: 'বড়', priceDelta: 3000 }] }),
      201,
    ).item;
    const variantId = dish.variants[0].id;
    const t = await f.newTable('hist');
    const made = await f.orderIn('served', { table: t, lines: [{ menuItemId: dish.id, variantId, qty: 2 }] });
    const placed = { id: made.orderId };
    const before = snapshotOf(await f.getOrder(placed.id));
    expect(before.items[0]).toMatchObject({ name: 'পুরনো নাম', unitPrice: 18000, qty: 2, lineTotal: 36000 });

    // Everything the menu can do to an item, and a change of the restaurant's rates.
    f.ok(await edit(dish.id, { price: 99999 }));
    f.ok(await edit(dish.id, { nameBn: 'নতুন নাম' }));
    f.ok(await edit(dish.id, { variants: [{ id: variantId, name: 'বিশাল', priceDelta: 50000 }] }));
    f.ok(await f.call(f.tok.manager, 'patch', `/menu/items/${dish.id}/availability`, { isAvailable: false }));
    f.ok(await edit(dish.id, { isActive: false }));
    f.ok(await f.call(f.tok.owner, 'patch', '/restaurant', { vatPercent: 15, serviceChargePercent: 0 }));

    expect(snapshotOf(await f.getOrder(placed.id))).toEqual(before);

    // …and so do the bill, the payment and the report built from it.
    const bill = await f.bill(made.sessionId);
    expect(bill.total).toBe(before.total);
    const paid = f.ok(await f.payCash(made.sessionId, [placed.id], before.total), 201).payment;
    expect(paid.amount).toBe(before.total);
    expect(snapshotOf(await f.getOrder(placed.id))).toEqual(before);
    const top = f.ok(await f.call(f.tok.owner, 'get', '/reports/top-items')).items.find((i) => i.menuItemId === dish.id);
    expect(top).toMatchObject({ name: 'পুরনো নাম', qty: 2, revenue: 36000 }); // the report remembers the dish as it was sold
    f.ok(await f.call(f.tok.owner, 'patch', '/restaurant', { vatPercent: 5, serviceChargePercent: 10 }));
  });

  test('a waiter editing an order keeps the price of the lines that were already on it, and prices only NEW lines at today’s price', async () => {
    const dish = f.ok(await f.call(f.tok.owner, 'post', '/menu/items', { categoryId: f.category.id, nameBn: 'edit-dish', price: 10000 }), 201).item;
    const t = await f.newTable('edit');
    const guest = await f.guestToken(t);
    const placed = f.ok(await f.placeAs(guest, [{ menuItemId: dish.id, qty: 1 }]), 201).order;
    f.ok(await edit(dish.id, { price: 20000 })); // gets dearer while the order waits for the waiter
    const confirmed = f.ok(await f.call(f.tok.waiter, 'patch', `/orders/${placed.id}/confirm`, { items: [{ menuItemId: dish.id, qty: 2 }, { menuItemId: f.items.side.id, qty: 1 }] })).order;
    const line = (id) => confirmed.items.find((i) => i.menuItemId === id);
    expect(line(dish.id).unitPrice).toBe(10000); // the price the customer saw
    expect(line(f.items.side.id).unitPrice).toBe(PRICES.side); // a newly added dish: today's price
  });

  test('a price change is audited with the old and the new price, a rename and a delete too', async () => {
    const dish = f.ok(await f.call(f.tok.owner, 'post', '/menu/items', { categoryId: f.category.id, nameBn: 'audited', price: 7000 }), 201).item;
    f.ok(await edit(dish.id, { price: 8000 }));
    f.ok(await edit(dish.id, { nameBn: 'audited-2' }));
    f.ok(await f.call(f.tok.owner, 'delete', `/menu/items/${dish.id}`), 204);
    const rows = f.ok(await f.call(f.tok.owner, 'get', '/audit?limit=100')).items.filter((r) => r.entityId === dish.id);
    const actions = rows.map((r) => r.action);
    for (const a of ['menu.item.create', 'menu.item.price_change', 'menu.item.update', 'menu.item.delete']) expect(actions).toContain(a);
    const price = rows.find((r) => r.action === 'menu.item.price_change');
    expect(JSON.stringify(price.before)).toContain('7000');
    expect(JSON.stringify(price.after)).toContain('8000');
    expect(price.actorId).toBe(f.w.owner.id);
  });
});

describe('deleting a dish', () => {
  test('an item that was ever ordered is hidden, not erased: the orders still show it and it can be brought back', async () => {
    const dish = f.ok(await f.call(f.tok.owner, 'post', '/menu/items', { categoryId: f.category.id, nameBn: 'ordered-once', price: 4000 }), 201).item;
    const t = await f.newTable('del');
    const { order } = await f.place(t, [{ menuItemId: dish.id, qty: 1 }]);
    const res = await f.call(f.tok.owner, 'delete', `/menu/items/${dish.id}`);
    expect(res.status).toBe(200);
    expect((await f.getOrder(order.id)).items[0].name).toBe('ordered-once');
    const guest = await f.guestToken(t);
    const again = await f.placeAs(guest, [{ menuItemId: dish.id, qty: 1 }]);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ITEM_UNAVAILABLE');
    f.ok(await edit(dish.id, { isActive: true }));
    expect((await f.placeAs(guest, [{ menuItemId: dish.id, qty: 1 }])).status).toBe(201);
  });

  test('an item that was never ordered is really removed, and ordering it is a plain 404', async () => {
    const dish = f.ok(await f.call(f.tok.owner, 'post', '/menu/items', { categoryId: f.category.id, nameBn: 'never-ordered', price: 4000 }), 201).item;
    f.ok(await f.call(f.tok.owner, 'delete', `/menu/items/${dish.id}`), 204);
    expect((await f.call(f.tok.owner, 'get', `/menu/items/${dish.id}`)).status).toBe(404);
    const guest = await f.guestToken(await f.newTable('del2'));
    expect((await f.placeAs(guest, [{ menuItemId: dish.id, qty: 1 }])).status).toBe(404);
  });

  test('a category with dishes cannot be deleted, and hiding it does not touch past orders', async () => {
    const cat = f.ok(await f.call(f.tok.owner, 'post', '/menu/categories', { nameBn: 'অস্থায়ী' }), 201).category;
    const dish = f.ok(await f.call(f.tok.owner, 'post', '/menu/items', { categoryId: cat.id, nameBn: 'in-temp', price: 3000 }), 201).item;
    const del = await f.call(f.tok.owner, 'delete', `/menu/categories/${cat.id}`);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('IN_USE');
    const { order } = await f.place(await f.newTable('cat'), [{ menuItemId: dish.id, qty: 1 }]);
    f.ok(await f.call(f.tok.owner, 'patch', `/menu/categories/${cat.id}`, { isActive: false }));
    expect((await f.getOrder(order.id)).items[0].name).toBe('in-temp');
  });
});

describe('a customer ordering something that sold out since the menu loaded', () => {
  const makeDish = async (name) => f.ok(await f.call(f.tok.owner, 'post', '/menu/items', { categoryId: f.category.id, nameBn: name, price: 5000 }), 201).item;
  const soldOut = (id) => f.call(f.tok.manager, 'patch', `/menu/items/${id}/availability`, { isAvailable: false });

  test('ITEM_UNAVAILABLE names exactly the lines that are gone, creates nothing, and the cart can be fixed and resent', async () => {
    const [a, b, c] = [await makeDish('a-dish'), await makeDish('b-dish'), await makeDish('c-dish')];
    const t = await f.newTable('soldout');
    const guest = await f.guestToken(t);
    const lines = [{ menuItemId: a.id, qty: 1 }, { menuItemId: b.id, qty: 2 }, { menuItemId: c.id, qty: 1 }];
    f.ok(await soldOut(a.id));
    f.ok(await soldOut(c.id));
    const before = f.ok(await f.call(f.tok.owner, 'get', `/orders?tableId=${t.id}`)).items.length;
    const res = await f.placeAs(guest, lines);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ITEM_UNAVAILABLE');
    expect(unavailableIds(res).sort()).toEqual([a.id, c.id].sort()); // not b: it is still on the menu
    expect(f.ok(await f.call(f.tok.owner, 'get', `/orders?tableId=${t.id}`)).items.length).toBe(before);
    // Remove the two gone lines and send again: accepted.
    const ok = await f.placeAs(guest, [lines[1]]);
    expect(ok.status).toBe(201);
    expect(ok.body.order.total).toBeGreaterThan(0);
  });

  test('it is the same for a hidden item, and when the same sold-out item is on two lines it is named once', async () => {
    const a = await makeDish('hidden-dish');
    const guest = await f.guestToken(await f.newTable('hide'));
    f.ok(await edit(a.id, { isActive: false }));
    const res = await f.placeAs(guest, [{ menuItemId: a.id, qty: 1 }, { menuItemId: a.id, qty: 2, note: 'আবার' }]);
    expect(res.status).toBe(409);
    expect(unavailableIds(res)).toEqual([a.id]);
  });

  test('a waiter placing the same order gets the same answer, and a sold-out item can come back', async () => {
    const a = await makeDish('back-dish');
    const t = await f.newTable('back');
    f.ok(await soldOut(a.id));
    const body = { clientOrderId: crypto.randomUUID(), tableId: t.id, items: [{ menuItemId: a.id, qty: 1 }] };
    const res = await f.call(f.tok.waiter, 'post', '/orders', body);
    expect([res.status, res.body.error.code]).toEqual([409, 'ITEM_UNAVAILABLE']);
    f.ok(await f.call(f.tok.manager, 'patch', `/menu/items/${a.id}/availability`, { isAvailable: true }));
    expect((await f.call(f.tok.waiter, 'post', '/orders', body)).status).toBe(201); // the same clientOrderId: the refused attempt left nothing behind
  });

  test('the public menu keeps a sold-out dish but marks it so, and a hidden dish is not listed at all', async () => {
    const a = await makeDish('shown-dish');
    const hid = await makeDish('hidden-from-menu');
    const t = await f.newTable('menu');
    const items = async () => (await request(app).get(`/api/v1/public/r/menu/t/${t.qrToken}`)).body.menu.categories.flatMap((c) => c.items);
    const find = async (name) => (await items()).find((i) => i.nameBn === name);
    expect((await find('shown-dish')).isAvailable).toBe(true);
    f.ok(await soldOut(a.id));
    expect((await find('shown-dish')).isAvailable).toBe(false); // listed, but the customer sees "sold out" and cannot add it
    f.ok(await edit(hid.id, { isActive: false }));
    expect(await find('hidden-from-menu')).toBeUndefined();
  });

  test('an unknown variant on a real dish is a 400 that names the line, not a silent price', async () => {
    const guest = await f.guestToken(await f.newTable('var'));
    const res = await f.placeAs(guest, [{ menuItemId: f.items.main.id, variantId: '000000000000000000000001', qty: 1 }]);
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.error.details)).toContain('variantId');
  });
});
