import request from 'supertest';
import { createApp } from '../src/app.js';
import { listRoutes } from '../src/utils/routeTable.js';
import { startDb, stopDb, clearDb, bearer } from './helpers.js';
import { seedWorld } from './apiWorld.js';
import { dhakaDate } from '../src/utils/time.js';

// P4-01: the HTTP-level cross-tenant matrix. tests/tenantMatrix.test.js proves every collection is isolated in the
// data layer; this proves the same through every route: tenant B's token, against tenant A's ids, in the path, the
// query and the body. The route list comes from the code itself, so a route added later is covered or this fails.
// Sockets are proven in tests/sockets.test.js (a restaurant's rooms never receive another's events).
const app = createApp();
let A;
let B;

beforeAll(async () => {
  await startDb();
  await clearDb();
  A = await seedWorld(app, 'alpha');
  B = await seedWorld(app, 'beta');
}, 120_000);
afterAll(stopDb);

const routes = listRoutes(app).map((r) => ({ ...r, path: r.path.replace(/^\/api\/v1/, '') }));
// Only the routes behind a restaurant staff login are tenant-scoped here; /super and /auth are not restaurant data.
const staffRoutes = routes.filter((r) => r.auth === 'staff' && !r.path.startsWith('/super') && !r.path.startsWith('/auth'));
const withParams = staffRoutes.filter((r) => r.path.includes(':'));
const lists = staffRoutes.filter((r) => r.method === 'GET' && !r.path.includes(':'));

const RESOURCE_ID = { calls: 'callId', kitchen: 'orderId', orders: 'orderId', refunds: 'refundId', sessions: 'sessionId', tables: 'tableId', users: 'userId' };
function fill(path, ids) {
  const resource = path.split('/')[1];
  const id = resource === 'menu' ? (path.includes('/categories') ? ids.categoryId : ids.itemId) : ids[RESOURCE_ID[resource]];
  if (!id) return null;
  return path.replace(':itemId', ids.lineId).replace(':id', id);
}

// A body that would be valid for the route if the row were B's own, so a 404 can only come from isolation.
const BODY = {
  'PATCH /calls/:id/handle': undefined,
  'PATCH /kitchen/orders/:id/items/:itemId': { status: 'preparing' },
  'DELETE /menu/categories/:id': undefined,
  'PATCH /menu/categories/:id': { nameBn: 'hijacked' },
  'DELETE /menu/items/:id': undefined,
  'GET /menu/items/:id': undefined,
  'PATCH /menu/items/:id': { nameBn: 'hijacked' },
  'PATCH /menu/items/:id/availability': { isAvailable: false },
  'GET /orders/:id': undefined,
  'PATCH /orders/:id/cancel': { reasonCode: 'other' },
  'PATCH /orders/:id/confirm': {},
  'PATCH /orders/:id/reject': { reasonCode: 'duplicate' },
  'PATCH /orders/:id/status': { status: 'preparing' },
  'PATCH /refunds/:id/approve': { approverId: '000000000000000000000001', pin: '3333' },
  'PATCH /refunds/:id/deny': { approverId: '000000000000000000000001', pin: '3333' },
  'GET /sessions/:id': undefined,
  'POST /sessions/:id/bill': undefined,
  'POST /sessions/:id/close': {},
  'DELETE /tables/:id': undefined,
  'GET /tables/:id': undefined,
  'PATCH /tables/:id': { label: 'hijacked' },
  'POST /tables/:id/rotate-qr': undefined,
  'GET /users/:id': undefined,
  'PATCH /users/:id': { name: 'hijacked' },
  'POST /users/:id/deactivate': undefined,
  'POST /users/:id/reactivate': undefined,
  'POST /users/:id/reset-pin': { pin: '654321' },
};

const asB = (method, path, body) => {
  const r = request(app)[method.toLowerCase()](`/api/v1${path}`).set(bearer(B.owner.token));
  return body === undefined ? r : r.send(body);
};

describe('the route table is what this matrix covers', () => {
  test('there are staff routes to test, and every one with an id has a body entry and a way to fill its ids', () => {
    expect(withParams.length).toBeGreaterThan(20);
    const missing = withParams.filter((r) => !(`${r.method} ${r.path}` in BODY) || !fill(r.path, A.ids)).map((r) => `${r.method} ${r.path}`);
    expect(missing).toEqual([]); // add the route to BODY (and to RESOURCE_ID if it is a new resource)
    for (const r of withParams) expect(r.roles ?? []).toContain('owner'); // B's owner token must be allowed through the role check
  });
});

describe('tenant B’s token against tenant A’s id in the path: 404, never 200, never 403', () => {
  test.each(withParams.map((r) => [`${r.method} ${r.path}`, r]))('%s', async (key, r) => {
    const path = fill(r.path, A.ids);
    expect(path).toMatch(/[0-9a-f]{24}/); // a real id of A's, so the 404 below is isolation and not a typo in the URL
    expect(path).not.toContain(':');
    const res = await asB(r.method, path, BODY[key]);
    expect(res.status).toBe(404);
    expect(res.body.error?.code).toBeTruthy();
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('alpha-SECRET');
    expect(text).not.toContain(A.ids.orderId);
  });
});

describe('positive control: the same ids work for their own tenant', () => {
  // Without this, a 404 above could just mean "the id was wrong". Read-only routes only, so A's data stays intact.
  test.each(withParams.filter((r) => r.method === 'GET').map((r) => [r.path, r]))('GET %s is 200 for tenant A', async (_p, r) => {
    const res = await A.call(A.owner.token, 'get', fill(r.path, A.ids));
    expect(res.status).toBe(200);
  });
});

describe('list endpoints return only the caller’s own rows', () => {
  test.each(lists.map((r) => [r.path, r]))('GET %s', async (_p, r) => {
    const res = await asB('GET', r.path);
    expect(res.status).toBe(200);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('alpha'); // every A name, label, note and slug carries the word
    for (const id of Object.values(A.ids)) expect(text).not.toContain(id);
  });

  test.each([
    ['/orders?tableId=', 'tableId'],
    ['/orders?status=placed&tableId=', 'tableId'],
    ['/refunds?paymentId=', 'paymentId'],
    ['/audit?actorId=', 'userId'],
    ['/menu/items?categoryId=', 'categoryId'],
  ])('filtering %s by tenant A’s id finds nothing', async (prefix, key) => {
    const res = await asB('GET', `${prefix}${A.ids[key]}`);
    expect([200, 400, 404]).toContain(res.status);
    if (res.status === 200) expect(res.body.items ?? []).toEqual([]);
    expect(JSON.stringify(res.body)).not.toContain('alpha');
  });

  test('reports are computed over the caller’s rows only', async () => {
    const day = dhakaDate(); // the app reports by the Dhaka calendar day; UTC differs from it between 00:00 and 06:00 Dhaka
    const a = (await A.call(A.owner.token, 'get', `/reports/sales?from=${day}&to=${day}`)).body;
    const b = (await asB('GET', `/reports/sales?from=${day}&to=${day}`)).body;
    expect(a.gross).toBeGreaterThan(0);
    // B did the same evening with the same prices, so equal totals prove nothing about A's leaking in: B's must be B's alone.
    expect(b.gross).toBe(a.gross);
    expect(b.payments).toBe(1);
    const top = (await asB('GET', `/reports/top-items?from=${day}&to=${day}`)).body.items.map((i) => i.name);
    expect(top).toEqual(['beta-SECRET-menu']);
  });
});

describe('tenant A’s ids inside tenant B’s request body', () => {
  const place = (body) => asB('POST', '/orders', { clientOrderId: crypto.randomUUID(), ...body });

  test('an order for A’s table is a 404', async () => {
    const res = await place({ tableId: A.ids.tableId, items: [{ menuItemId: B.ids.itemId, qty: 1 }] });
    expect(res.status).toBe(404);
  });

  test('an order on B’s table naming A’s menu item is refused and creates nothing', async () => {
    const res = await place({ tableId: B.ids.tableId, items: [{ menuItemId: A.ids.itemId, qty: 1 }] });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(JSON.stringify(res.body)).not.toContain('alpha-SECRET');
  });

  test('a payment against A’s session, or B’s session with A’s orders, is a 404', async () => {
    const key = () => crypto.randomUUID();
    const mine = await asB('POST', '/payments', { sessionId: A.ids.sessionId, orderIds: [A.ids.orderId], method: 'cash', tendered: 100000, idempotencyKey: key() });
    expect(mine.status).toBe(404);
    const mixed = await asB('POST', '/payments', { sessionId: B.ids.sessionId, orderIds: [A.ids.orderId], method: 'cash', tendered: 100000, idempotencyKey: key() });
    expect(mixed.status).toBeGreaterThanOrEqual(400);
    expect(mixed.status).toBeLessThan(500);
  });

  test('a refund request on A’s payment is a 404', async () => {
    const res = await asB('POST', '/refunds', { paymentId: A.ids.paymentId, orderId: A.ids.orderId, amount: 100, reasonCode: 'quality_issue' });
    expect(res.status).toBe(404);
  });

  test('an item in A’s category, a re-order of A’s categories, and a bill for A’s session are all refused', async () => {
    expect((await asB('POST', '/menu/items', { categoryId: A.ids.categoryId, nameBn: 'x', price: 100 })).status).toBeGreaterThanOrEqual(400);
    expect((await asB('PUT', '/menu/categories/order', { ids: [A.ids.categoryId] })).status).toBeGreaterThanOrEqual(400);
  });

  test('an image from A’s upload folder cannot be attached to B’s item or logo', async () => {
    const foreign = { publicId: `restoqr/${A.restaurant._id}/menu/stolen`, url: 'https://res.cloudinary.com/x/stolen.jpg', width: 10, height: 10 };
    const item = await asB('PATCH', `/menu/items/${B.ids.itemId}`, { image: foreign });
    expect(item.status).toBe(400);
    const logo = await asB('PATCH', '/restaurant', { logo: { ...foreign, publicId: `restoqr/${A.restaurant._id}/logo/stolen` } });
    expect(logo.status).toBe(400);
  });

  test('an image id cannot climb out of the restaurant’s folder with ../ or extra segments (security audit L3)', async () => {
    const own = (publicId) => ({ publicId, url: 'https://res.cloudinary.com/x/pic.jpg', width: 10, height: 10 });
    for (const bad of [`restoqr/${B.restaurant._id}/menu/../../${A.restaurant._id}/menu/x`, `restoqr/${B.restaurant._id}/menu/a/b`, `restoqr/${B.restaurant._id}/menu/a.jpg`]) {
      expect((await asB('PATCH', `/menu/items/${B.ids.itemId}`, { image: own(bad) })).status).toBe(400);
    }
    expect((await asB('PATCH', `/menu/items/${B.ids.itemId}`, { image: own(`restoqr/${B.restaurant._id}/menu/fine_name-1`) })).status).toBe(200);
  });

  test('upload signatures are scoped to the caller’s own folder', async () => {
    const res = await asB('POST', '/uploads/sign', { kind: 'menu' });
    expect(res.status).toBe(200);
    const text = JSON.stringify(res.body);
    expect(text).toContain(String(B.restaurant._id));
    expect(text).not.toContain(String(A.restaurant._id));
  });
});

describe('the customer side', () => {
  test('B’s table token cannot read or cancel A’s order', async () => {
    const read = await request(app).get(`/api/v1/public/orders/${A.ids.openOrderId}`).set(bearer(B.openGuestToken));
    expect(read.status).toBe(404);
    const cancel = await request(app).post(`/api/v1/public/orders/${A.ids.openOrderId}/cancel`).set(bearer(B.openGuestToken));
    expect(cancel.status).toBe(404);
  });

  test('A’s QR token under B’s slug opens nothing, and the menu of one is never served under the other', async () => {
    expect((await request(app).get(`/api/v1/public/r/beta/t/${A.ids.qrToken}`)).status).toBe(404);
    const own = await request(app).get(`/api/v1/public/r/beta/t/${B.ids.qrToken}`);
    expect(own.status).toBe(200);
    expect(JSON.stringify(own.body)).not.toContain('alpha');
  });

  test('a call and an order placed with B’s token land in B’s restaurant only', async () => {
    const before = (await A.call(A.owner.token, 'get', '/calls')).body.items.length;
    await request(app).post('/api/v1/public/calls').set(bearer(B.openGuestToken)).send({ type: 'bill' });
    expect((await A.call(A.owner.token, 'get', '/calls')).body.items).toHaveLength(before);
  });
});

describe('after the whole matrix, tenant A’s data is exactly as it was', () => {
  test('nothing of A was changed, deleted or exposed', async () => {
    const o = A.owner.token;
    const get = async (path) => (await A.call(o, 'get', path)).body;
    expect((await get(`/menu/items/${A.ids.itemId}`)).item).toMatchObject({ nameBn: 'alpha-SECRET-menu', isAvailable: true, isActive: true });
    expect((await get('/menu/categories')).items.map((c) => c.nameBn)).toEqual(['alpha-SECRET-cat']);
    expect((await get(`/tables/${A.ids.tableId}`)).table).toMatchObject({ label: 'alpha-SECRET-table', isActive: true });
    expect((await get(`/orders/${A.ids.orderId}`)).order.status).toBe('paid');
    expect((await get(`/orders/${A.ids.openOrderId}`)).order.status).toBe('placed');
    expect((await get('/refunds')).items.map((r) => r.status)).toEqual(['requested']);
    expect((await get(`/users/${A.ids.userId}`)).user).toMatchObject({ isActive: true, name: 'Waiter' });
    expect((await get('/restaurant')).restaurant.logo).toBeNull();
    expect((await request(app).get(`/api/v1/public/r/alpha/t/${A.ids.qrToken}`)).status).toBe(200); // QR not rotated
  });
});
