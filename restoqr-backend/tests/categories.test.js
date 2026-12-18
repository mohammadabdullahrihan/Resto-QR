import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { MenuItem } from '../src/models/MenuItem.js';
import { Category } from '../src/models/Category.js';
import { runUnscoped, runWithTenant } from '../src/utils/tenantContext.js';

const app = createApp();
beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

const url = '/api/v1/menu/categories';
const create = (t, body) => request(app).post(url).set(bearer(t)).send(body);
const list = async (t) => (await request(app).get(url).set(bearer(t))).body.items;
const audits = (action) => runUnscoped(() => AuditLog.find({ action }).sort({ createdAt: 1 }));

describe('create & list', () => {
  test('owner and manager create categories; they are appended in order and audited', async () => {
    const w = await makeWorld(request, app);
    const a = await create(w.owner.token, { nameBn: 'ভাত', nameEn: 'Rice' });
    expect(a.status).toBe(201);
    expect(a.body.category).toMatchObject({ nameBn: 'ভাত', nameEn: 'Rice', sortOrder: 0, isActive: true });
    const b = await create(w.manager.token, { nameBn: 'পানীয়' });
    expect(b.body.category).toMatchObject({ sortOrder: 1, nameEn: null });
    expect((await list(w.owner.token)).map((c) => c.nameBn)).toEqual(['ভাত', 'পানীয়']);
    expect(await audits('menu.category.create')).toHaveLength(2);
  });

  test('every staff role can read; anonymous cannot', async () => {
    const w = await makeWorld(request, app);
    await create(w.owner.token, { nameBn: 'ভাত' });
    for (const who of [w.owner, w.manager, w.cashier, w.waiter, w.kitchen]) expect(await list(who.token)).toHaveLength(1);
    expect((await request(app).get(url)).status).toBe(401);
  });

  test('cashier, waiter and kitchen cannot write (403)', async () => {
    const w = await makeWorld(request, app);
    const c = (await create(w.owner.token, { nameBn: 'ভাত' })).body.category;
    for (const who of [w.cashier, w.waiter, w.kitchen]) {
      expect((await create(who.token, { nameBn: 'x' })).status).toBe(403);
      expect((await request(app).patch(`${url}/${c.id}`).set(bearer(who.token)).send({ nameBn: 'y' })).status).toBe(403);
      expect((await request(app).delete(`${url}/${c.id}`).set(bearer(who.token))).status).toBe(403);
      expect((await request(app).put(`${url}/order`).set(bearer(who.token)).send({ ids: [c.id] })).status).toBe(403);
    }
    expect(await list(w.owner.token)).toHaveLength(1);
  });

  test('duplicate name → 409 (also on rename); the same name is fine in another restaurant', async () => {
    const w = await makeWorld(request, app);
    const w2 = await makeWorld(request, app, 'beta');
    await create(w.owner.token, { nameBn: 'ভাত' });
    const dup = await create(w.owner.token, { nameBn: 'ভাত' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE');
    const other = (await create(w.owner.token, { nameBn: 'ডাল' })).body.category;
    expect((await request(app).patch(`${url}/${other.id}`).set(bearer(w.owner.token)).send({ nameBn: 'ভাত' })).status).toBe(409);
    expect((await create(w2.owner.token, { nameBn: 'ভাত' })).status).toBe(201);
  });

  test.each([
    ['empty name', { nameBn: '  ' }],
    ['61-char name', { nameBn: 'ক'.repeat(61) }],
    ['missing name', { nameEn: 'x' }],
    ['unknown field (sortOrder is server-controlled)', { nameBn: 'x', sortOrder: 5 }],
    ['unknown field restaurantId', { nameBn: 'x', restaurantId: '64b7f0c2a1b2c3d4e5f60718' }],
  ])('validation: %s → 400', async (_n, body) => {
    const w = await makeWorld(request, app);
    expect((await create(w.owner.token, body)).status).toBe(400);
  });
});

describe('update', () => {
  test('renames, toggles active, audits before/after, and rejects an empty body', async () => {
    const w = await makeWorld(request, app);
    const c = (await create(w.owner.token, { nameBn: 'ভাত' })).body.category;
    const res = await request(app).patch(`${url}/${c.id}`).set(bearer(w.manager.token)).send({ nameBn: 'ভাত ও রুটি', isActive: false });
    expect(res.body.category).toMatchObject({ nameBn: 'ভাত ও রুটি', isActive: false });
    const [row] = await audits('menu.category.update');
    expect(row.before).toMatchObject({ nameBn: 'ভাত', isActive: true });
    expect(row.after).toMatchObject({ nameBn: 'ভাত ও রুটি', isActive: false });
    expect((await request(app).patch(`${url}/${c.id}`).set(bearer(w.owner.token)).send({})).status).toBe(400);
  });
});

describe('delete', () => {
  test('deletes an empty category (audited); refuses one that still has items (409 IN_USE)', async () => {
    const w = await makeWorld(request, app);
    const empty = (await create(w.owner.token, { nameBn: 'খালি' })).body.category;
    const used = (await create(w.owner.token, { nameBn: 'ভরা' })).body.category;
    await runWithTenant(w.restaurant._id, () => MenuItem.create({ categoryId: used.id, nameBn: 'ডাল', price: 5000, isActive: false }));

    const refused = await request(app).delete(`${url}/${used.id}`).set(bearer(w.owner.token));
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('IN_USE'); // even a soft-deleted item blocks it
    expect((await request(app).delete(`${url}/${empty.id}`).set(bearer(w.owner.token))).status).toBe(204);
    expect((await list(w.owner.token)).map((c) => c.nameBn)).toEqual(['ভরা']);
    expect(await audits('menu.category.delete')).toHaveLength(1);
  });
});

describe('reorder', () => {
  test('PUT /order sets the order from the id list', async () => {
    const w = await makeWorld(request, app);
    const ids = [];
    for (const n of ['এক', 'দুই', 'তিন']) ids.push((await create(w.owner.token, { nameBn: n })).body.category.id);
    const res = await request(app).put(`${url}/order`).set(bearer(w.owner.token)).send({ ids: [ids[2], ids[0], ids[1]] });
    expect(res.status).toBe(200);
    expect(res.body.items.map((c) => c.nameBn)).toEqual(['তিন', 'এক', 'দুই']);
    expect((await list(w.owner.token)).map((c) => c.sortOrder)).toEqual([0, 1, 2]);
  });

  test('rejects duplicates, an empty list, junk, and any id from another restaurant (nothing changes)', async () => {
    const w = await makeWorld(request, app);
    const w2 = await makeWorld(request, app, 'beta');
    const mine = (await create(w.owner.token, { nameBn: 'এক' })).body.category.id;
    const mine2 = (await create(w.owner.token, { nameBn: 'দুই' })).body.category.id;
    const theirs = (await create(w2.owner.token, { nameBn: 'অন্য' })).body.category.id;
    const put = (ids) => request(app).put(`${url}/order`).set(bearer(w.owner.token)).send({ ids });
    expect((await put([mine, mine])).status).toBe(400);
    expect((await put([])).status).toBe(400);
    expect((await put(['nope'])).status).toBe(400);
    expect((await put([mine2, theirs, mine])).status).toBe(404);
    expect((await list(w.owner.token)).map((c) => c.id)).toEqual([mine, mine2]);
  });
});

describe('tenant isolation', () => {
  test('another restaurant\'s category is 404 for patch and delete, and never listed', async () => {
    const w = await makeWorld(request, app);
    const w2 = await makeWorld(request, app, 'beta');
    const theirs = (await create(w2.owner.token, { nameBn: 'গোপন' })).body.category.id;
    expect(await list(w.owner.token)).toEqual([]);
    expect((await request(app).patch(`${url}/${theirs}`).set(bearer(w.owner.token)).send({ nameBn: 'hijack' })).status).toBe(404);
    expect((await request(app).delete(`${url}/${theirs}`).set(bearer(w.owner.token))).status).toBe(404);
    expect((await request(app).patch(`${url}/not-an-id`).set(bearer(w.owner.token)).send({ nameBn: 'x' })).status).toBe(404);
    expect((await runUnscoped(() => Category.findById(theirs))).nameBn).toBe('গোপন');
  });
});
