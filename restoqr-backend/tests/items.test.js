import http from 'node:http';
import { jest } from '@jest/globals';
import request from 'supertest';
import mongoose from '../src/config/mongoose.js';
import { createApp } from '../src/app.js';
import { initSockets, getIo } from '../src/sockets/index.js';
import { cloudinary } from '../src/config/cloudinary.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { MenuItem } from '../src/models/MenuItem.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

const app = createApp();
let destroy;
beforeAll(async () => {
  await startDb();
  initSockets(http.createServer());
});
afterAll(async () => {
  getIo()?.close();
  await stopDb();
});
beforeEach(async () => {
  await clearDb();
  destroy = jest.spyOn(cloudinary.uploader, 'destroy').mockResolvedValue({ result: 'ok' });
});
afterEach(() => jest.restoreAllMocks());

const items = '/api/v1/menu/items';
const cats = '/api/v1/menu/categories';
const audits = (action) => runUnscoped(() => AuditLog.find({ action }).sort({ createdAt: 1 }));

async function setup(slug) {
  const w = await makeWorld(request, app, slug);
  const cat = (await request(app).post(cats).set(bearer(w.owner.token)).send({ nameBn: 'ভাত' })).body.category;
  const make = async (over = {}, token = w.manager.token) =>
    request(app).post(items).set(bearer(token)).send({ categoryId: cat.id, nameBn: 'খিচুড়ি', price: 15000, ...over });
  return { w, cat, make };
}
const img = (rid, name = 'a') => ({ publicId: `restoqr/${rid}/menu/${name}`, url: `https://res.cloudinary.com/demo/image/upload/v1/restoqr/${rid}/menu/${name}.jpg`, width: 400, height: 300, version: 1 });

describe('create', () => {
  test('manager creates an item; price is integer paisa; appended to its category; audited', async () => {
    const { w, cat, make } = await setup();
    const res = await make({ nameEn: 'Khichuri', descriptionBn: 'গরম', prepTimeMin: 15, tags: ['ঝাল'], variants: [{ name: 'বড়', priceDelta: 5000 }, { name: 'ছোট', priceDelta: -2000 }] });
    expect(res.status).toBe(201);
    expect(res.body.item).toMatchObject({ categoryId: cat.id, nameBn: 'খিচুড়ি', price: 15000, sortOrder: 0, isAvailable: true, isActive: true, prepTimeMin: 15, tags: ['ঝাল'], image: null });
    expect(res.body.item.variants.map((v) => v.priceDelta)).toEqual([5000, -2000]);
    expect(res.body.item.variants.every((v) => /^[a-f0-9]{24}$/.test(v.id))).toBe(true);
    expect((await make({ nameBn: 'ডাল' })).body.item.sortOrder).toBe(1);
    expect(await audits('menu.item.create')).toHaveLength(2);
    expect(w.owner.token).toBeTruthy();
  });

  test.each([
    ['float price', { price: 150.5 }],
    ['zero price', { price: 0 }],
    ['negative price', { price: -1 }],
    ['price above ৳1,00,000', { price: 10_000_001 }],
    ['string price', { price: '150' }],
    ['no name', { nameBn: '' }],
    ['11 variants', { variants: Array.from({ length: 11 }, (_, i) => ({ name: `v${i}`, priceDelta: 1 })) }],
    ['float priceDelta', { variants: [{ name: 'x', priceDelta: 1.5 }] }],
    ['variant that makes price < 1', { price: 1000, variants: [{ name: 'x', priceDelta: -1000 }] }],
    ['variant above the max', { price: 10_000_000, variants: [{ name: 'x', priceDelta: 1 }] }],
    ['duplicate variant names', { variants: [{ name: 'বড়', priceDelta: 1 }, { name: 'বড়', priceDelta: 2 }] }],
    ['9 tags', { tags: Array.from({ length: 9 }, (_, i) => `t${i}`) }],
    ['21-char tag', { tags: ['ক'.repeat(21)] }],
    ['prep time 181', { prepTimeMin: 181 }],
    ['client-controlled sortOrder', { sortOrder: 3 }],
    ['client-supplied restaurantId', { restaurantId: '64b7f0c2a1b2c3d4e5f60718' }],
  ])('validation: %s → 400', async (_n, over) => {
    const { make } = await setup();
    expect((await make(over)).status).toBe(400);
  });

  test('a category from another restaurant → 404 and nothing is created', async () => {
    const { w, make } = await setup();
    const b = await setup('beta');
    expect((await request(app).post(items).set(bearer(w.owner.token)).send({ categoryId: b.cat.id, nameBn: 'x', price: 100 })).status).toBe(404);
    expect(await runUnscoped(() => MenuItem.countDocuments())).toBe(0);
    expect(make).toBeTruthy();
  });

  test('image: accepts this restaurant\'s menu upload; rejects another\'s, other folders and non-Cloudinary URLs', async () => {
    const { w, make } = await setup();
    const rid = w.restaurant._id;
    expect((await make({ image: img(rid) })).body.item.image).toMatchObject({ width: 400, height: 300, version: 1 });
    expect((await make({ nameBn: 'a', image: img('64b7f0c2a1b2c3d4e5f60718') })).status).toBe(400);
    expect((await make({ nameBn: 'b', image: { ...img(rid), publicId: `restoqr/${rid}/logo/x` } })).status).toBe(400);
    expect((await make({ nameBn: 'c', image: { ...img(rid), url: 'https://evil.example/x.jpg' } })).status).toBe(400);
  });

  test('cashier / waiter / kitchen cannot create (403)', async () => {
    const { w, make } = await setup();
    for (const who of [w.cashier, w.waiter, w.kitchen]) expect((await make({}, who.token)).status).toBe(403);
  });
});

describe('allergens (D93)', () => {
  test('are chosen from the fixed list, stored once each, returned, changeable, and default to none', async () => {
    const { make } = await setup();
    expect((await make({})).body.item.allergens).toEqual([]);
    const res = await make({ allergens: ['milk', 'nuts'] });
    expect(res.status).toBe(201);
    expect(res.body.item.allergens).toEqual(['milk', 'nuts']);
    const upd = await request(app).patch(`${items}/${res.body.item.id}`).set(bearer((await setup('beta')).w.owner.token)).send({ allergens: ['egg'] });
    expect(upd.status).toBe(404); // another restaurant's token cannot touch it
  });

  test('an unknown allergen, a repeated one, or a free-text one is a 400', async () => {
    const { make } = await setup();
    for (const allergens of [['bananas'], ['milk', 'milk'], ['Milk'], 'milk']) {
      const res = await make({ allergens });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  test('a change is saved and the guest menu carries them', async () => {
    const { w, make } = await setup('gamma');
    const id = (await make({ allergens: ['gluten'] })).body.item.id;
    const upd = await request(app).patch(`${items}/${id}`).set(bearer(w.owner.token)).send({ allergens: ['gluten', 'soy'] });
    expect(upd.status).toBe(200);
    expect(upd.body.item.allergens).toEqual(['gluten', 'soy']);
    const table = (await request(app).post('/api/v1/tables').set(bearer(w.owner.token)).send({ label: '৯' })).body.table;
    const entry = await request(app).get(`/api/v1/public/r/gamma/t/${table.qrToken}`);
    const dish = entry.body.menu.categories.flatMap((c) => c.items).find((i) => i.id === id);
    expect(dish.allergens).toEqual(['gluten', 'soy']);
  });
});

describe('read', () => {
  test('every staff role lists and reads; filters work; anonymous → 401', async () => {
    const { w, cat, make } = await setup();
    const a = (await make({ nameBn: 'এক' })).body.item;
    const b = (await make({ nameBn: 'দুই', isAvailable: false })).body.item;
    await make({ nameBn: 'তিন', isActive: false });
    for (const who of [w.owner, w.manager, w.cashier, w.waiter, w.kitchen]) {
      expect((await request(app).get(items).set(bearer(who.token))).body.items).toHaveLength(3);
    }
    const q = async (s) => (await request(app).get(`${items}?${s}`).set(bearer(w.owner.token))).body.items.map((i) => i.nameBn);
    expect(await q('active=true')).toEqual(['এক', 'দুই']);
    expect(await q('available=false')).toEqual(['দুই']);
    expect(await q(`categoryId=${cat.id}&active=true&available=true`)).toEqual(['এক']);
    expect((await request(app).get(`${items}/${a.id}`).set(bearer(w.kitchen.token))).body.item.nameBn).toBe('এক');
    expect((await request(app).get(`${items}?active=maybe`).set(bearer(w.owner.token))).status).toBe(400);
    expect((await request(app).get(items)).status).toBe(401);
    expect(b.isAvailable).toBe(false);
  });
});

describe('update & price audit', () => {
  test('a price change writes menu.item.price_change with before/after (and variants)', async () => {
    const { w, make } = await setup();
    const item = (await make({ variants: [{ name: 'বড়', priceDelta: 5000 }] })).body.item;
    const res = await request(app).patch(`${items}/${item.id}`).set(bearer(w.manager.token)).send({ price: 18000 });
    expect(res.body.item.price).toBe(18000);
    const [row] = await audits('menu.item.price_change');
    expect(row.before).toEqual({ price: 15000, variants: [{ name: 'বড়', priceDelta: 5000 }] });
    expect(row.after).toEqual({ price: 18000, variants: [{ name: 'বড়', priceDelta: 5000 }] });
    expect(await audits('menu.item.update')).toHaveLength(0); // only the price moved
  });

  test('changing only a variant delta is a price change; changing only a name is not', async () => {
    const { w, make } = await setup();
    const item = (await make({ variants: [{ name: 'বড়', priceDelta: 5000 }] })).body.item;
    const v = item.variants[0];
    await request(app).patch(`${items}/${item.id}`).set(bearer(w.owner.token)).send({ variants: [{ id: v.id, name: 'বড়', priceDelta: 6000 }] });
    expect(await audits('menu.item.price_change')).toHaveLength(1);
    const r2 = await request(app).patch(`${items}/${item.id}`).set(bearer(w.owner.token)).send({ nameBn: 'নতুন নাম' });
    expect(r2.body.item.variants[0].id).toBe(v.id); // variant ids are stable across edits
    expect(await audits('menu.item.price_change')).toHaveLength(1);
    expect(await audits('menu.item.update')).toHaveLength(1);
  });

  test('a no-op update writes no audit; invalid combos are rejected without saving', async () => {
    const { w, make } = await setup();
    const item = (await make({ variants: [{ name: 'বড়', priceDelta: 5000 }] })).body.item;
    await request(app).patch(`${items}/${item.id}`).set(bearer(w.owner.token)).send({ nameBn: 'খিচুড়ি', price: 15000 });
    expect(await audits('menu.item.update')).toHaveLength(0);
    // lowering the base price so that an existing negative variant would go ≤ 0
    await request(app).patch(`${items}/${item.id}`).set(bearer(w.owner.token)).send({ variants: [{ name: 'ছোট', priceDelta: -10000 }] });
    const bad = await request(app).patch(`${items}/${item.id}`).set(bearer(w.owner.token)).send({ price: 5000 });
    expect(bad.status).toBe(400);
    expect((await request(app).get(`${items}/${item.id}`).set(bearer(w.owner.token))).body.item.price).toBe(15000);
    expect((await request(app).patch(`${items}/${item.id}`).set(bearer(w.owner.token)).send({})).status).toBe(400);
  });

  test('can move to another category of the same restaurant, not to another tenant\'s', async () => {
    const { w, make } = await setup();
    const c2 = (await request(app).post(cats).set(bearer(w.owner.token)).send({ nameBn: 'পানীয়' })).body.category;
    const other = await setup('beta');
    const item = (await make()).body.item;
    expect((await request(app).patch(`${items}/${item.id}`).set(bearer(w.owner.token)).send({ categoryId: c2.id })).body.item.categoryId).toBe(c2.id);
    expect((await request(app).patch(`${items}/${item.id}`).set(bearer(w.owner.token)).send({ categoryId: other.cat.id })).status).toBe(404);
  });

  test('replacing or removing the image destroys the old asset; an unchanged image does not', async () => {
    const { w, make } = await setup();
    const rid = w.restaurant._id;
    const item = (await make({ image: img(rid, 'one') })).body.item;
    const patch = (body) => request(app).patch(`${items}/${item.id}`).set(bearer(w.owner.token)).send(body);
    await patch({ image: img(rid, 'one') });
    expect(destroy).not.toHaveBeenCalled();
    await patch({ image: img(rid, 'two') });
    expect(destroy).toHaveBeenCalledWith(`restoqr/${rid}/menu/one`, expect.anything());
    const removed = await patch({ image: null });
    expect(removed.body.item.image).toBeNull();
    expect(destroy).toHaveBeenLastCalledWith(`restoqr/${rid}/menu/two`, expect.anything());
    expect((await patch({ image: img('64b7f0c2a1b2c3d4e5f60718') })).status).toBe(400);
  });

  test('a failing Cloudinary destroy never fails the request', async () => {
    const { w, make } = await setup();
    const item = (await make({ image: img(w.restaurant._id, 'one') })).body.item;
    destroy.mockRejectedValue(new Error('down'));
    expect((await request(app).patch(`${items}/${item.id}`).set(bearer(w.owner.token)).send({ image: null })).status).toBe(200);
  });
});

describe('availability', () => {
  test('toggle is instant, audited, and broadcast with a small payload to the restaurant room only', async () => {
    const { w, make } = await setup();
    const item = (await make()).body.item;
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    const res = await request(app).patch(`${items}/${item.id}/availability`).set(bearer(w.manager.token)).send({ isAvailable: false });
    expect(res.body.item.isAvailable).toBe(false);
    const [packet, opts] = spy.mock.calls.at(-1);
    expect(packet.data[0]).toBe('menu:updated');
    expect(packet.data[1]).toMatchObject({ itemId: item.id, isAvailable: false });
    expect([...opts.rooms]).toEqual([`r:${w.restaurant._id}:all`]);
    expect(await audits('menu.item.update')).toHaveLength(1);
    expect((await request(app).patch(`${items}/${item.id}/availability`).set(bearer(w.owner.token)).send({ isAvailable: 'no' })).status).toBe(400);
    expect((await request(app).patch(`${items}/${item.id}/availability`).set(bearer(w.owner.token)).send({ isAvailable: true, price: 1 })).status).toBe(400);
  });

  test('the kitchen can flip the sold-out switch, and the change is audited as theirs', async () => {
    const { w, make } = await setup();
    const item = (await make()).body.item;
    const res = await request(app).patch(`${items}/${item.id}/availability`).set(bearer(w.kitchen.token)).send({ isAvailable: false });
    expect(res.status).toBe(200);
    expect(res.body.item.isAvailable).toBe(false);
    const log = await runUnscoped(() => AuditLog.findOne({ entityId: item.id, action: 'menu.item.update' }).sort({ createdAt: -1 }));
    expect(String(log.actorId)).toBe(String(w.kitchen.id));
  });

  test('the kitchen can NOT edit the rest of a dish (price, name) or delete it', async () => {
    const { w, make } = await setup();
    const item = (await make()).body.item;
    expect((await request(app).patch(`${items}/${item.id}`).set(bearer(w.kitchen.token)).send({ price: 1 })).status).toBe(403);
    expect((await request(app).delete(`${items}/${item.id}`).set(bearer(w.kitchen.token))).status).toBe(403);
  });

  test('waiter/cashier cannot toggle (they do not know what the kitchen has left)', async () => {
    const { w, make } = await setup();
    const item = (await make()).body.item;
    for (const who of [w.cashier, w.waiter]) {
      expect((await request(app).patch(`${items}/${item.id}/availability`).set(bearer(who.token)).send({ isAvailable: false })).status).toBe(403);
    }
  });
});

describe('delete', () => {
  test('hard-deletes an unreferenced item, destroys its image, audits it', async () => {
    const { w, make } = await setup();
    const item = (await make({ image: img(w.restaurant._id, 'gone') })).body.item;
    const res = await request(app).delete(`${items}/${item.id}`).set(bearer(w.manager.token));
    expect(res.status).toBe(204);
    expect(destroy).toHaveBeenCalledWith(`restoqr/${w.restaurant._id}/menu/gone`, expect.anything());
    expect(await runUnscoped(() => MenuItem.countDocuments())).toBe(0);
    expect((await audits('menu.item.delete'))[0].after).toEqual({ soft: false });
  });

  test('an item referenced by an order is only hidden, and keeps its image', async () => {
    const { w, make } = await setup();
    const item = (await make({ image: img(w.restaurant._id, 'kept') })).body.item;
    // A raw order line referencing the item (as an order created by the ordering API would).
    await mongoose.connection.collection('orders').insertOne({ restaurantId: w.restaurant._id, items: [{ menuItemId: new mongoose.Types.ObjectId(item.id) }] });
    const res = await request(app).delete(`${items}/${item.id}`).set(bearer(w.owner.token));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ hidden: true });
    expect(destroy).not.toHaveBeenCalled();
    expect((await request(app).get(`${items}/${item.id}`).set(bearer(w.owner.token))).body.item.isActive).toBe(false);
  });
});

describe('role gating & tenant isolation', () => {
  test('non-editors get 403 on every write', async () => {
    const { w, make } = await setup();
    const item = (await make()).body.item;
    for (const who of [w.cashier, w.waiter, w.kitchen]) {
      expect((await request(app).patch(`${items}/${item.id}`).set(bearer(who.token)).send({ price: 1 })).status).toBe(403);
      expect((await request(app).delete(`${items}/${item.id}`).set(bearer(who.token))).status).toBe(403);
    }
  });

  test('another restaurant\'s item is 404 for read, update, availability and delete', async () => {
    const a = await setup();
    const b = await setup('beta');
    const theirs = (await b.make({ nameBn: 'গোপন' })).body.item;
    const t = a.w.owner.token;
    expect((await request(app).get(items).set(bearer(t))).body.items).toEqual([]);
    expect((await request(app).get(`${items}/${theirs.id}`).set(bearer(t))).status).toBe(404);
    expect((await request(app).patch(`${items}/${theirs.id}`).set(bearer(t)).send({ price: 1 })).status).toBe(404);
    expect((await request(app).patch(`${items}/${theirs.id}/availability`).set(bearer(t)).send({ isAvailable: false })).status).toBe(404);
    expect((await request(app).delete(`${items}/${theirs.id}`).set(bearer(t))).status).toBe(404);
    expect((await request(app).get(`${items}/xyz`).set(bearer(t))).status).toBe(404);
    expect((await runUnscoped(() => MenuItem.findById(theirs.id))).price).toBe(15000);
  });
});
