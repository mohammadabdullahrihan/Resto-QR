import request from 'supertest';
import { createApp } from '../src/app.js';
import { verifyTableToken } from '../src/modules/auth/tokens.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

const app = createApp();
beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

const api = (t, method, path, body) => request(app)[method](`/api/v1${path}`).set(bearer(t)).send(body);

async function seeded(slug = 'alpha') {
  const w = await makeWorld(request, app, slug);
  const cat = (await api(w.owner.token, 'post', '/menu/categories', { nameBn: 'ভাত', nameEn: 'Rice' })).body.category;
  const empty = (await api(w.owner.token, 'post', '/menu/categories', { nameBn: 'খালি' })).body.category;
  const hiddenCat = (await api(w.owner.token, 'post', '/menu/categories', { nameBn: 'লুকানো', isActive: false })).body.category;
  const mk = async (categoryId, over) => (await api(w.owner.token, 'post', '/menu/items', { categoryId, price: 12000, ...over })).body.item;
  const khichuri = await mk(cat.id, { nameBn: 'খিচুড়ি', nameEn: 'Khichuri', variants: [{ name: 'বড়', priceDelta: 3000 }], tags: ['ঝাল'], prepTimeMin: 10 });
  const soldOut = await mk(cat.id, { nameBn: 'পোলাও', isAvailable: false });
  const hidden = await mk(cat.id, { nameBn: 'বন্ধ আইটেম', isActive: false });
  await mk(hiddenCat.id, { nameBn: 'লুকানো ক্যাটাগরির আইটেম' });
  const table = (await api(w.owner.token, 'post', '/tables', { label: '৫', section: 'ছাদ' })).body.table;
  return { w, cat, empty, khichuri, soldOut, hidden, table, url: `/api/v1/public/r/${slug}/t/${table.qrToken}` };
}

describe('GET /public/r/:slug/t/:qrToken', () => {
  test('returns restaurant, table, only active categories/items (sold-out kept, flagged) and a table session token', async () => {
    const s = await seeded();
    const res = await request(app).get(s.url);
    expect(res.status).toBe(200);
    expect(res.body.restaurant).toMatchObject({ slug: 'alpha', ordersEnabled: true });
    expect(res.body.table).toEqual({ id: s.table.id, label: '৫', section: 'ছাদ', kind: 'dine' }); // kind (D98) is how the guest app tells a table from the takeaway link; nothing else

    const cats = res.body.menu.categories;
    expect(cats.map((c) => c.nameBn)).toEqual(['ভাত']); // no empty / inactive categories
    expect(cats[0].items.map((i) => i.nameBn)).toEqual(['খিচুড়ি', 'পোলাও']); // no inactive item
    expect(cats[0].items[0]).toMatchObject({ price: 12000, variants: [{ name: 'বড়', priceDelta: 3000 }], tags: ['ঝাল'], isAvailable: true, prepTimeMin: 10 });
    expect(cats[0].items[1].isAvailable).toBe(false);

    const payload = verifyTableToken(res.body.sessionToken);
    expect(payload).toMatchObject({ tableId: s.table.id, restaurantId: String(s.w.restaurant._id), rot: 0 });
  });

  test('the table session token is refused by every staff endpoint', async () => {
    const s = await seeded();
    const { sessionToken } = (await request(app).get(s.url)).body;
    expect((await request(app).get('/api/v1/menu/items').set(bearer(sessionToken))).status).toBe(401);
    expect((await request(app).get('/api/v1/users').set(bearer(sessionToken))).status).toBe(401);
  });

  test('payload excludes every internal field', async () => {
    const s = await seeded();
    const text = JSON.stringify((await request(app).get(s.url)).body);
    for (const leak of ['restaurantId', 'qrToken', 'qrRotatedAt', 'isActive', 'sortOrder', 'publicId', 'plan', 'subscriptionStatus', 'phone', 'createdAt', 'Hash', 'password', '_id', '__v']) {
      expect(text).not.toContain(`"${leak}"`);
    }
    expect(text).not.toContain(s.table.qrToken);
  });

  test('headers: Cache-Control private/revalidate and a content ETag', async () => {
    const s = await seeded();
    const res = await request(app).get(s.url);
    expect(res.headers['cache-control']).toBe('private, max-age=0, must-revalidate');
    expect(res.headers.etag).toMatch(/^W\/"[A-Za-z0-9_-]+"$/);
    const again = await request(app).get(s.url);
    expect(again.headers.etag).toBe(res.headers.etag); // same content → same tag, though the token differs
    expect(again.body.sessionToken).toBeTruthy();
  });

  test('conditional request: 304 only for a caller that already holds a valid session; otherwise a full 200 with a token', async () => {
    const s = await seeded();
    const first = await request(app).get(s.url);
    const etag = first.headers.etag;

    const noSession = await request(app).get(s.url).set('If-None-Match', etag);
    expect(noSession.status).toBe(200);
    expect(noSession.body.sessionToken).toBeTruthy();

    const withSession = await request(app).get(s.url).set('If-None-Match', etag).set(bearer(first.body.sessionToken));
    expect(withSession.status).toBe(304);

    // content changed → 200, and the still-valid session is not re-issued
    await api(s.w.owner.token, 'patch', `/menu/items/${s.khichuri.id}`, { price: 13000 });
    const changed = await request(app).get(s.url).set('If-None-Match', etag).set(bearer(first.body.sessionToken));
    expect(changed.status).toBe(200);
    expect(changed.body.sessionToken).toBeNull();
    expect(changed.body.menu.categories[0].items[0].price).toBe(13000);
  });

  test('availability changes show up immediately', async () => {
    const s = await seeded();
    await api(s.w.owner.token, 'patch', `/menu/items/${s.khichuri.id}/availability`, { isAvailable: false });
    const items = (await request(app).get(s.url)).body.menu.categories[0].items;
    expect(items.find((i) => i.nameBn === 'খিচুড়ি').isAvailable).toBe(false);
  });

  test('ordersEnabled=false is reported, not an error', async () => {
    const s = await seeded();
    await api(s.w.owner.token, 'patch', '/restaurant', { ordersEnabled: false });
    const res = await request(app).get(s.url);
    expect(res.status).toBe(200);
    expect(res.body.restaurant.ordersEnabled).toBe(false);
  });

  test('a suspended restaurant → 403 ACCOUNT_SUSPENDED', async () => {
    const s = await seeded();
    await runUnscoped(() => Restaurant.updateOne({ _id: s.w.restaurant._id }, { subscriptionStatus: 'suspended' }));
    const res = await request(app).get(s.url);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });
});

describe('every bad QR is the same 404', () => {
  test('wrong slug, another restaurant\'s slug, unknown token, malformed token, inactive table', async () => {
    const a = await seeded();
    const b = await seeded('beta');
    const get = (path) => request(app).get(`/api/v1/public/r/${path}`);
    const statuses = await Promise.all([
      get(`nope/t/${a.table.qrToken}`), // unknown slug
      get(`beta/t/${a.table.qrToken}`), // real slug, but the token belongs to alpha
      get(`alpha/t/${b.table.qrToken}`), // real slug, token belongs to beta
      get('alpha/t/AAAAAAAAAAAAAAAAAAAAAA'), // well-formed but unknown token
      get('alpha/t/short'), // malformed token
      get(`alpha/t/${a.table.qrToken}%20`), // junk suffix
    ]);
    expect(statuses.map((r) => r.status)).toEqual([404, 404, 404, 404, 404, 404]);
    expect(new Set(statuses.map((r) => JSON.stringify(r.body))).size).toBe(1); // indistinguishable

    await api(a.w.owner.token, 'patch', `/tables/${a.table.id}`, { isActive: false });
    expect((await get(`alpha/t/${a.table.qrToken}`)).status).toBe(404);
  });

  test('slug matching is case-insensitive; the token is case-sensitive', async () => {
    const s = await seeded();
    expect((await request(app).get(s.url.replace('/alpha/', '/ALPHA/'))).status).toBe(200);
    const swapped = s.table.qrToken.replace(/[a-z]/, (c) => c.toUpperCase()).replace(/[A-Z]/, (c) => c.toLowerCase());
    if (swapped !== s.table.qrToken) expect((await request(app).get(`/api/v1/public/r/alpha/t/${swapped}`)).status).toBe(404);
  });

  test('a rotated QR: the old URL is 404, the new one works', async () => {
    const s = await seeded();
    const rotated = (await api(s.w.owner.token, 'post', `/tables/${s.table.id}/rotate-qr`)).body.table;
    expect((await request(app).get(s.url)).status).toBe(404);
    const res = await request(app).get(`/api/v1/public/r/alpha/t/${rotated.qrToken}`);
    expect(res.status).toBe(200);
    expect(verifyTableToken(res.body.sessionToken).rot).toBe(new Date(rotated.qrRotatedAt).getTime());
  });
});

describe('tenant isolation of the menu', () => {
  test('a table never sees another restaurant\'s items', async () => {
    const a = await seeded();
    const b = await seeded('beta');
    await api(b.w.owner.token, 'post', '/menu/items', { categoryId: b.cat.id, nameBn: 'শুধু বেটা', price: 100 });
    const names = (await request(app).get(a.url)).body.menu.categories.flatMap((c) => c.items.map((i) => i.nameBn));
    expect(names).not.toContain('শুধু বেটা');
  });
});
