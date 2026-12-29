import request from 'supertest';
import { createApp } from '../src/app.js';
import mongoose from '../src/config/mongoose.js';
import { startDb, stopDb, clearDb, makeWorld, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD, OWNER_PASSWORD, bearer } from './helpers.js';
import { User } from '../src/models/User.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { toOutletSummary, toOutletToday, toSuperRestaurantDetail, toPublicUser } from '../src/models/dto.js';
import { runUnscoped } from '../src/utils/tenantContext.js';
import { dhakaDate } from '../src/utils/time.js';

// D71: outlet groups. Several restaurants of one owner form a group: the owner has one login, switches between outlets, reads the
// combined sales and copies a menu from one outlet into another. Every outlet stays its own tenant; the group is only a server-side
// lookup (User.groupId <-> Restaurant.groupId), never an id the client can choose for itself.
const app = createApp();
const DAY = 86_400_000;
const FORBIDDEN_KEY = /hash|secret|totp|^password|^pin|groupid/i; // a flag such as mustChangePassword is not a secret
const keysDeep = (o, out = []) => {
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) (out.push(k), keysDeep(v, out));
  return out;
};
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const GHOST = '000000000000000000000001';

const get = (token, path) => request(app).get(`/api/v1${path}`).set(bearer(token));
const post = (token, path, body) => request(app).post(`/api/v1${path}`).set(bearer(token)).send(body);
const switchTo = (token, restaurantId) => post(token, '/outlets/switch', { restaurantId: String(restaurantId) });
const copyFrom = (token, fromRestaurantId) => post(token, '/outlets/copy-menu', { fromRestaurantId: String(fromRestaurantId) });
const ownerLogin = (slug) => loginAs(request, app, `owner@${slug}.test`, OWNER_PASSWORD);
const cookieOf = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('rq_refresh='))?.split(';')[0];
const rowOf = (rows, name) => rows.find((r) => r.name === name);

const restaurantDoc = (id) => runUnscoped(() => Restaurant.findById(id).lean());
const userDoc = (id) => runUnscoped(() => User.findById(id).lean());
const auditRows = (action) => runUnscoped(() => AuditLog.find({ action }).sort({ createdAt: 1 }).lean());
const raw = (name, filter = {}) => mongoose.connection.collection(name).find(filter).toArray();

let superToken;
let A; // alpha + alpha-2: the group under test
let A2;
let B; // beta + beta-2: another owner's group
let B2;
let G; // gamma: a stand-alone restaurant

let seq = 0;
const NOW = new Date();
const YESTERDAY = new Date(NOW.getTime() - DAY);
const paidOrder = (restaurantId, total, paidAt) => ({
  restaurantId: oid(restaurantId),
  orderDate: dhakaDate(paidAt),
  orderNo: ++seq,
  source: 'qr',
  status: 'paid',
  paidAt,
  subtotal: total,
  vat: 0,
  serviceCharge: 0,
  discount: 0,
  total,
  items: [],
});
const refundDoc = (restaurantId, amount, decidedAt) => ({ restaurantId: oid(restaurantId), status: 'approved', decidedAt, amount, paymentId: oid(GHOST), orderId: oid(GHOST) });
const sessionDoc = (restaurantId, open) => ({ restaurantId: oid(restaurantId), tableId: new mongoose.Types.ObjectId(), status: open ? 'open' : 'closed', isOpen: open, openedAt: NOW, orderIds: [] });

async function addOutlet(sourceId, name, extra = {}) {
  const res = await post(superToken, `/super/restaurants/${sourceId}/outlets`, { name, slug: name, ...extra });
  if (res.status !== 201) throw new Error(`addOutlet(${name}) → ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.restaurant;
}

beforeAll(async () => {
  await startDb();
  await clearDb();
  A = await makeWorld(request, app, 'alpha');
  B = await makeWorld(request, app, 'beta');
  G = await makeWorld(request, app, 'gamma');
  await makeSuperadmin();
  superToken = (await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD)).token;
  A2 = await addOutlet(A.restaurant._id, 'alpha-2');
  B2 = await addOutlet(B.restaurant._id, 'beta-2');

  // Trade, written the way tests/reports.test.js does it (raw driver), so the numbers below are exact.
  await mongoose.connection.collection('orders').insertMany([
    paidOrder(A.restaurant._id, 10_000, NOW),
    paidOrder(A.restaurant._id, 5_000, NOW),
    paidOrder(A2.id, 20_000, NOW),
    paidOrder(A2.id, 7_000, YESTERDAY),
    paidOrder(B.restaurant._id, 99_999, NOW),
    paidOrder(G.restaurant._id, 55_555, NOW),
  ]);
  await mongoose.connection.collection('refunds').insertMany([refundDoc(A.restaurant._id, 1_000, NOW)]);
  await mongoose.connection.collection('tablesessions').insertMany([
    sessionDoc(A.restaurant._id, true),
    sessionDoc(A.restaurant._id, false), // closed: not an open table
    sessionDoc(A2.id, true),
    sessionDoc(A2.id, true),
    sessionDoc(B.restaurant._id, true),
  ]);
}, 120_000);
afterAll(stopDb);

beforeEach(async () => {
  // Switching moves the owner, suspending changes access: put everything back so every test starts at alpha / beta, all active, no menus.
  await runUnscoped(async () => {
    await User.updateOne({ _id: A.owner.id }, { restaurantId: A.restaurant._id });
    await User.updateOne({ _id: B.owner.id }, { restaurantId: B.restaurant._id });
    await Restaurant.updateMany({}, { subscriptionStatus: 'active' });
  });
  await mongoose.connection.collection('auditlogs').deleteMany({}); // append-only at the model level: wipe through the raw driver (tests only)
  await mongoose.connection.collection('categories').deleteMany({});
  await mongoose.connection.collection('menuitems').deleteMany({});
});

describe('POST /super/restaurants/:id/outlets (the group link)', () => {
  test('creates the outlet with the source rates and plan, and links both restaurants and the source owners to one group', async () => {
    const w = await makeWorld(request, app, 'link');
    await runUnscoped(() => Restaurant.updateOne({ _id: w.restaurant._id }, { vatPercent: 5, serviceChargePercent: 10, plan: 'qr_basic' }));

    const res = await post(superToken, `/super/restaurants/${w.restaurant._id}/outlets`, { name: 'Link Gulshan', slug: 'link-gulshan', phone: '01711111111', address: 'Gulshan 1' });
    expect(res.status).toBe(201);
    const outlet = res.body.restaurant;
    expect(outlet).toMatchObject({ name: 'Link Gulshan', slug: 'link-gulshan', vatPercent: 5, serviceChargePercent: 10, plan: 'qr_basic', subscriptionStatus: 'active', phone: '01711111111', address: 'Gulshan 1' });
    expect(outlet.groupId).toBe(String(w.restaurant._id)); // the first outlet's id starts the group
    expect(outlet.outlets).toEqual([{ id: String(w.restaurant._id), name: 'link', slug: 'link' }]);

    const [source, created, owner, manager, waiter] = await Promise.all([restaurantDoc(w.restaurant._id), restaurantDoc(outlet.id), userDoc(w.owner.id), userDoc(w.manager.id), userDoc(w.waiter.id)]);
    expect(String(source.groupId)).toBe(String(w.restaurant._id));
    expect(String(created.groupId)).toBe(String(w.restaurant._id));
    expect(created.createdVia).toBe('admin');
    expect(created.paidUntil ?? null).toBeNull();
    expect(String(owner.groupId)).toBe(String(w.restaurant._id)); // only the owner becomes a group owner
    expect(manager.groupId ?? null).toBeNull();
    expect(waiter.groupId ?? null).toBeNull();
    expect(await runUnscoped(() => User.countDocuments({ restaurantId: created._id }))).toBe(0); // the owner switches in; no new users
  });

  test('a third outlet reuses the group, also when it is added from a sibling', async () => {
    const w = await makeWorld(request, app, 'tri');
    const second = await addOutlet(w.restaurant._id, 'tri-two');
    const third = await addOutlet(w.restaurant._id, 'tri-three');
    const fourth = await addOutlet(second.id, 'tri-four'); // added from the second outlet: still the same group
    for (const o of [second, third, fourth]) expect(o.groupId).toBe(String(w.restaurant._id));

    const detail = await get(superToken, `/super/restaurants/${w.restaurant._id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.restaurant.groupId).toBe(String(w.restaurant._id));
    expect(detail.body.restaurant.outlets.map((o) => o.slug)).toEqual(['tri-two', 'tri-three', 'tri-four']); // the siblings, not itself
    for (const o of detail.body.restaurant.outlets) expect(Object.keys(o).sort()).toEqual(['id', 'name', 'slug']);

    const owner = await ownerLogin('tri');
    expect(owner.body.user.isGroupOwner).toBe(true);
    expect((await get(owner.token, '/outlets')).body.outlets).toHaveLength(4);
  });

  test('a stand-alone restaurant has no group in the platform view, and its owner is not a group owner', async () => {
    const detail = await get(superToken, `/super/restaurants/${G.restaurant._id}`);
    expect(detail.body.restaurant).toMatchObject({ groupId: null, outlets: [] });
    const login = await ownerLogin('gamma');
    expect(login.body.user.isGroupOwner).toBe(false);
    expect(Object.keys(login.body.user)).not.toContain('groupId');
  });

  test('a duplicate code is refused like createRestaurant (409 DUPLICATE) and nothing is linked', async () => {
    const w = await makeWorld(request, app, 'dup');
    const res = await post(superToken, `/super/restaurants/${w.restaurant._id}/outlets`, { name: 'Again', slug: 'alpha' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE');
    expect((await restaurantDoc(w.restaurant._id)).groupId ?? null).toBeNull();
    expect((await userDoc(w.owner.id)).groupId ?? null).toBeNull();
    expect(await runUnscoped(() => Restaurant.countDocuments({ name: 'Again' }))).toBe(0);
  });

  test('unknown source is 404, a bad body is 400, and the platform audit row has no restaurantId', async () => {
    expect((await post(superToken, `/super/restaurants/${GHOST}/outlets`, { name: 'X', slug: 'xyz-1' })).status).toBe(404);
    expect((await post(superToken, `/super/restaurants/not-an-id/outlets`, { name: 'X', slug: 'xyz-1' })).status).toBe(404);
    const bad = await post(superToken, `/super/restaurants/${G.restaurant._id}/outlets`, { name: '', slug: 'Bad Slug!' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');

    const w = await makeWorld(request, app, 'audited');
    const outlet = await addOutlet(w.restaurant._id, 'audited-two');
    const rows = await auditRows('restaurant.outlet_create');
    expect(rows).toHaveLength(1); // the failed attempts above wrote nothing
    expect(rows[0].restaurantId ?? null).toBeNull();
    expect(rows[0].entity).toBe('restaurant');
    expect(String(rows[0].entityId)).toBe(outlet.id);
    expect(rows[0].after).toMatchObject({ slug: 'audited-two', sourceName: 'audited' });
  });
});

describe('GET /outlets', () => {
  test('a group owner sees the active outlets of the group and which one is current', async () => {
    const res = await get(A.owner.token, '/outlets');
    expect(res.status).toBe(200);
    expect(res.body.outlets.map((o) => o.name)).toEqual(['alpha', 'alpha-2']);
    expect(rowOf(res.body.outlets, 'alpha')).toEqual({ id: String(A.restaurant._id), name: 'alpha', slug: 'alpha', isCurrent: true, subscriptionStatus: 'active', paidUntil: null });
    expect(rowOf(res.body.outlets, 'alpha-2')).toMatchObject({ id: A2.id, slug: 'alpha-2', isCurrent: false });
    expect(Object.keys(res.body.outlets[0]).sort()).toEqual(['id', 'isCurrent', 'name', 'paidUntil', 'slug', 'subscriptionStatus']);
  });

  test('a stand-alone owner gets just their own restaurant', async () => {
    const res = await get(G.owner.token, '/outlets');
    expect(res.status).toBe(200);
    expect(res.body.outlets).toEqual([{ id: String(G.restaurant._id), name: 'gamma', slug: 'gamma', isCurrent: true, subscriptionStatus: 'active', paidUntil: null }]);
  });

  test('the other group is never listed, and a suspended outlet is left out', async () => {
    const b = await get(B.owner.token, '/outlets');
    expect(b.body.outlets.map((o) => o.name)).toEqual(['beta', 'beta-2']);
    expect(JSON.stringify(b.body)).not.toContain(A2.id);

    await runUnscoped(() => Restaurant.updateOne({ _id: A2.id }, { subscriptionStatus: 'suspended' }));
    expect((await get(A.owner.token, '/outlets')).body.outlets.map((o) => o.name)).toEqual(['alpha']);
  });

  test('the response carries no secret and no group id', async () => {
    const res = await get(A.owner.token, '/outlets');
    expect(keysDeep(res.body).filter((k) => FORBIDDEN_KEY.test(k))).toEqual([]);
  });
});

describe('POST /outlets/switch', () => {
  test('moves the owner: the new token works there, the old one is refused, a refresh lands on the new outlet, and it is audited', async () => {
    const first = await ownerLogin('alpha'); // a real session: token + refresh cookie, signed in at alpha
    const res = await switchTo(first.token, A2.id);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ role: 'owner', restaurantId: A2.id, isGroupOwner: true });
    expect(keysDeep(res.body.user).filter((k) => FORBIDDEN_KEY.test(k))).toEqual([]);
    const newCookie = cookieOf(res);
    expect(newCookie).toBeTruthy();
    expect(newCookie).not.toBe(first.cookie);
    expect(res.headers['set-cookie'].join(';')).toMatch(/HttpOnly/i);

    // The new token is an owner token of alpha-2 ...
    const mine = await get(res.body.accessToken, '/outlets');
    expect(mine.status).toBe(200);
    expect(rowOf(mine.body.outlets, 'alpha-2').isCurrent).toBe(true);
    expect(rowOf(mine.body.outlets, 'alpha').isCurrent).toBe(false);
    expect((await get(res.body.accessToken, '/restaurant')).body.restaurant.slug).toBe('alpha-2');

    // ... and the old one stops working at once (its restaurantId no longer matches the user's).
    const old = await get(first.token, '/outlets');
    expect(old.status).toBe(401);
    expect(old.body.error.code).toBe('TOKEN_INVALID');
    expect((await get(first.token, '/restaurant')).status).toBe(401);

    // A refresh, with the new cookie or with the cookie of the session before the switch, lands on the new outlet.
    for (const cookie of [newCookie, first.cookie]) {
      const refreshed = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
      expect(refreshed.status).toBe(200);
      expect(refreshed.body.user.restaurantId).toBe(A2.id);
    }

    expect(String((await userDoc(A.owner.id)).restaurantId)).toBe(A2.id);
    const rows = await auditRows('auth.outlet_switch');
    expect(rows).toHaveLength(1);
    expect(String(rows[0].restaurantId)).toBe(A2.id); // written in the TARGET outlet's trail
    expect(String(rows[0].actorId)).toBe(A.owner.id);
    expect(rows[0].before).toEqual({ restaurantId: String(A.restaurant._id), name: 'alpha' });
    expect(rows[0].after).toEqual({ restaurantId: A2.id, name: 'alpha-2' });
  });

  test('the owner can go back, and the audit trail shows up in the outlet owner audit screen', async () => {
    const there = await switchTo(A.owner.token, A2.id);
    const back = await switchTo(there.body.accessToken, A.restaurant._id);
    expect(back.status).toBe(200);
    expect(back.body.user.restaurantId).toBe(String(A.restaurant._id));
    const trail = await get(back.body.accessToken, '/audit?action=auth.outlet_switch');
    expect(trail.status).toBe(200);
    expect(trail.body.items).toHaveLength(1); // the "back" move is in alpha's own trail; the first one is in alpha-2's
  });

  test('switching to the current outlet is a no-op that still returns a fresh working session', async () => {
    const res = await switchTo(A.owner.token, A.restaurant._id);
    expect(res.status).toBe(200);
    expect(res.body.user.restaurantId).toBe(String(A.restaurant._id));
    expect(cookieOf(res)).toBeTruthy();
    expect((await get(res.body.accessToken, '/outlets')).status).toBe(200);
    expect(await auditRows('auth.outlet_switch')).toHaveLength(0);
    expect(String((await userDoc(A.owner.id)).restaurantId)).toBe(String(A.restaurant._id));
  });

  test('a restaurant of ANOTHER group, a stand-alone restaurant, and an unknown id are all a plain 404 and move nothing', async () => {
    for (const target of [B.restaurant._id, B2.id, G.restaurant._id, GHOST]) {
      const res = await switchTo(A.owner.token, target);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
    expect(String((await userDoc(A.owner.id)).restaurantId)).toBe(String(A.restaurant._id));
    expect((await get(A.owner.token, '/outlets')).status).toBe(200); // the token is still good
    expect(await auditRows('auth.outlet_switch')).toHaveLength(0);

    // The other way round: the other group's owner cannot enter alpha, and a stand-alone owner cannot enter anything but itself.
    expect((await switchTo(B.owner.token, A2.id)).status).toBe(404);
    expect((await switchTo(B.owner.token, A.restaurant._id)).status).toBe(404);
    expect((await switchTo(G.owner.token, A.restaurant._id)).status).toBe(404);
    const self = await switchTo(G.owner.token, G.restaurant._id);
    expect(self.status).toBe(200);
  });

  test('a malformed body is a 400', async () => {
    for (const body of [{}, { restaurantId: 'nope' }, { restaurantId: 42 }]) {
      const res = await post(A.owner.token, '/outlets/switch', body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  test('a suspended outlet cannot be entered: 403 ACCOUNT_SUSPENDED, and the owner stays where they are', async () => {
    await runUnscoped(() => Restaurant.updateOne({ _id: A2.id }, { subscriptionStatus: 'suspended' }));
    const res = await switchTo(A.owner.token, A2.id);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
    expect(String((await userDoc(A.owner.id)).restaurantId)).toBe(String(A.restaurant._id));
    expect((await get(A.owner.token, '/outlets')).status).toBe(200);
    expect(await auditRows('auth.outlet_switch')).toHaveLength(0);
  });
});

describe('every outlets route is owner only', () => {
  const ROUTES = [
    ['get', '/outlets'],
    ['post', '/outlets/switch', { restaurantId: GHOST }],
    ['get', '/outlets/overview'],
    ['get', '/outlets/report'],
    ['post', '/outlets/copy-menu', { fromRestaurantId: GHOST }],
  ];

  test.each(['manager', 'cashier', 'waiter', 'kitchen'])('%s gets 403 on all of them', async (role) => {
    for (const [method, path, body] of ROUTES) {
      const req = request(app)[method](`/api/v1${path}`).set(bearer(A[role].token));
      const res = await (body ? req.send(body) : req);
      expect([method, path, res.status]).toEqual([method, path, 403]);
      expect(res.body.error.code).toBe('ROLE_FORBIDDEN');
    }
    expect(String((await userDoc(A.owner.id)).restaurantId)).toBe(String(A.restaurant._id));
  });

  test('without a token it is 401', async () => {
    for (const [method, path, body] of ROUTES) {
      const req = request(app)[method](`/api/v1${path}`);
      expect((await (body ? req.send(body) : req)).status).toBe(401);
    }
  });
});

describe('GET /outlets/overview (today, every outlet)', () => {
  test('adds up the outlets of the group: orders, money in paisa, refunds, net and open tables', async () => {
    const res = await get(A.owner.token, '/outlets/overview');
    expect(res.status).toBe(200);
    expect(res.body.outlets).toHaveLength(2);
    expect(rowOf(res.body.outlets, 'alpha')).toEqual({ id: String(A.restaurant._id), name: 'alpha', orders: 2, gross: 15_000, refunds: 1_000, net: 14_000, openTables: 1 });
    expect(rowOf(res.body.outlets, 'alpha-2')).toEqual({ id: A2.id, name: 'alpha-2', orders: 1, gross: 20_000, refunds: 0, net: 20_000, openTables: 2 }); // yesterday's 7,000 is not today
    expect(res.body.totals).toEqual({ orders: 3, gross: 35_000, refunds: 1_000, net: 34_000, openTables: 3 });
  });

  test('is the same wherever in the group the owner stands', async () => {
    const there = await switchTo(A.owner.token, A2.id);
    const res = await get(there.body.accessToken, '/outlets/overview');
    expect(res.body.totals).toEqual({ orders: 3, gross: 35_000, refunds: 1_000, net: 34_000, openTables: 3 });
  });

  test("the other group's owner sees only their own numbers", async () => {
    const res = await get(B.owner.token, '/outlets/overview');
    expect(res.status).toBe(200);
    expect(res.body.outlets.map((o) => o.name)).toEqual(['beta', 'beta-2']);
    expect(res.body.totals).toEqual({ orders: 1, gross: 99_999, refunds: 0, net: 99_999, openTables: 1 });
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(A2.id);
    expect(text).not.toContain(String(A.restaurant._id));
    expect(text).not.toContain('alpha');
  });

  test('a stand-alone owner sees just their own restaurant', async () => {
    const res = await get(G.owner.token, '/outlets/overview');
    expect(res.body.outlets).toHaveLength(1);
    expect(res.body.totals).toEqual({ orders: 1, gross: 55_555, refunds: 0, net: 55_555, openTables: 0 });
  });
});

describe('GET /outlets/report (a range, every outlet)', () => {
  const range = `from=${dhakaDate(YESTERDAY)}&to=${dhakaDate(NOW)}`;

  test('totals, one row per outlet and the per-day sum across outlets', async () => {
    const res = await get(A.owner.token, `/outlets/report?${range}`);
    expect(res.status).toBe(200);
    expect(res.body.from).toBe(dhakaDate(YESTERDAY));
    expect(res.body.to).toBe(dhakaDate(NOW));
    expect(res.body.totals).toEqual({ orders: 4, gross: 42_000, refunds: 1_000, net: 41_000, averageOrder: 10_500 });
    expect(rowOf(res.body.outlets, 'alpha')).toEqual({ id: String(A.restaurant._id), name: 'alpha', orders: 2, gross: 15_000, refunds: 1_000, net: 14_000 });
    expect(rowOf(res.body.outlets, 'alpha-2')).toEqual({ id: A2.id, name: 'alpha-2', orders: 2, gross: 27_000, refunds: 0, net: 27_000 });
    expect(res.body.byDay).toEqual([
      { date: dhakaDate(YESTERDAY), orders: 1, gross: 7_000, refunds: 0, net: 7_000 },
      { date: dhakaDate(NOW), orders: 3, gross: 35_000, refunds: 1_000, net: 34_000 },
    ]);
    // The rows add up to the totals, and the days add up to the totals.
    for (const key of ['orders', 'gross', 'refunds', 'net']) {
      expect(res.body.outlets.reduce((n, o) => n + o[key], 0)).toBe(res.body.totals[key]);
      expect(res.body.byDay.reduce((n, d) => n + d[key], 0)).toBe(res.body.totals[key]);
    }
    expect(Number.isInteger(res.body.totals.averageOrder)).toBe(true);
  });

  test('defaults to today, and the average order is a rounded integer of paisa', async () => {
    const res = await get(A.owner.token, '/outlets/report');
    expect(res.body.from).toBe(dhakaDate(NOW));
    expect(res.body.totals).toEqual({ orders: 3, gross: 35_000, refunds: 1_000, net: 34_000, averageOrder: 11_667 }); // 35,000 / 3 = 11,666.67
    expect(res.body.byDay).toHaveLength(1);
  });

  test('an empty range is zeros, not an error (average 0 with no orders)', async () => {
    const res = await get(A.owner.token, '/outlets/report?from=2020-01-01&to=2020-01-03');
    expect(res.status).toBe(200);
    expect(res.body.totals).toEqual({ orders: 0, gross: 0, refunds: 0, net: 0, averageOrder: 0 });
    expect(res.body.byDay.map((d) => d.date)).toEqual(['2020-01-01', '2020-01-02', '2020-01-03']);
  });

  test("each outlet's row is exactly what that outlet's own /reports/sales says (one definition of sales)", async () => {
    const group = await get(A.owner.token, `/outlets/report?${range}`);
    const own = await get(A.owner.token, `/reports/sales?${range}`);
    expect(rowOf(group.body.outlets, 'alpha')).toMatchObject({ orders: own.body.orders, gross: own.body.gross, refunds: own.body.refunds, net: own.body.net });

    const there = await switchTo(A.owner.token, A2.id);
    const own2 = await get(there.body.accessToken, `/reports/sales?${range}`);
    expect(rowOf(group.body.outlets, 'alpha-2')).toMatchObject({ orders: own2.body.orders, gross: own2.body.gross, refunds: own2.body.refunds, net: own2.body.net });
  });

  test('a bad range is a 400 like /reports/sales', async () => {
    for (const q of ['from=2026-12-20&to=2026-12-19', 'from=nope', 'from=2024-01-01&to=2026-12-31']) {
      const res = await get(A.owner.token, `/outlets/report?${q}`);
      expect([q, res.status]).toEqual([q, 400]);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  test("the other group's owner and a stand-alone owner never see alpha's numbers", async () => {
    const b = await get(B.owner.token, `/outlets/report?${range}`);
    expect(b.body.totals).toEqual({ orders: 1, gross: 99_999, refunds: 0, net: 99_999, averageOrder: 99_999 });
    expect(b.body.outlets.map((o) => o.name)).toEqual(['beta', 'beta-2']);
    expect(JSON.stringify(b.body)).not.toMatch(/alpha/);
    const g = await get(G.owner.token, `/outlets/report?${range}`);
    expect(g.body.totals).toMatchObject({ orders: 1, gross: 55_555 });
    expect(g.body.outlets.map((o) => o.name)).toEqual(['gamma']);
  });

  test('a suspended outlet drops out of the combined numbers', async () => {
    await runUnscoped(() => Restaurant.updateOne({ _id: A2.id }, { subscriptionStatus: 'suspended' }));
    const res = await get(A.owner.token, `/outlets/report?${range}`);
    expect(res.body.outlets.map((o) => o.name)).toEqual(['alpha']);
    expect(res.body.totals).toMatchObject({ orders: 2, gross: 15_000 });
  });
});

describe('POST /outlets/copy-menu', () => {
  const IMAGE = (restaurantId) => ({ publicId: `restoqr/${restaurantId}/menu/pic1`, url: 'https://res.cloudinary.com/demo/image/upload/pic1.jpg', width: 800, height: 600, version: 1 });
  const category = async (token, nameBn) => (await post(token, '/menu/categories', { nameBn })).body.category;
  const item = async (token, body) => {
    const res = await post(token, '/menu/items', body);
    if (res.status !== 201) throw new Error(`item ${body.nameBn} → ${res.status} ${JSON.stringify(res.body)}`);
    return res.body.item;
  };
  const byRestaurant = async (id) => ({
    categories: await raw('categories', { restaurantId: oid(id) }),
    items: await raw('menuitems', { restaurantId: oid(id) }),
  });

  // alpha (source): categories ভাত, Tea, Empty; four items, one with variants, tags and a picture, one switched off.
  async function seedSource() {
    const rice = await category(A.owner.token, 'ভাত');
    const tea = await category(A.owner.token, 'Tea');
    await category(A.owner.token, 'Empty');
    await item(A.owner.token, {
      categoryId: rice.id,
      nameBn: 'বিরিয়ানি',
      nameEn: 'Biryani',
      descriptionBn: 'কাচ্চি',
      price: 25_000,
      variants: [
        { name: 'হাফ', priceDelta: -5_000 },
        { name: 'ফুল', priceDelta: 0 },
      ],
      prepTimeMin: 20,
      tags: ['hot', 'spicy'],
      allergens: ['milk', 'nuts'],
      stockQty: 12, // a count belongs to the outlet's own kitchen: it must NOT travel
      isAvailable: false,
      image: IMAGE(A.restaurant._id),
    });
    await item(A.owner.token, { categoryId: rice.id, nameBn: 'পোলাও', price: 18_000 });
    await item(A.owner.token, { categoryId: tea.id, nameBn: 'Milk Tea', price: 3_000 });
    await item(A.owner.token, { categoryId: tea.id, nameBn: 'Black Tea', price: 2_500, isActive: false });
  }

  // alpha-2 (target) already has a "tea" category (same name, other case) with "MILK TEA" at another price and "Lemon Tea".
  async function seedTarget() {
    const there = await switchTo(A.owner.token, A2.id);
    const token = there.body.accessToken;
    const tea = await category(token, 'tea');
    await item(token, { categoryId: tea.id, nameBn: 'MILK TEA', price: 9_999 });
    await item(token, { categoryId: tea.id, nameBn: 'Lemon Tea', price: 4_000 });
    return token;
  }

  test('merges into the current outlet: categories reused, same-name items skipped, everything else copied, no pictures', async () => {
    await seedSource();
    const sourceBefore = await byRestaurant(A.restaurant._id);
    const token = await seedTarget();

    const res = await copyFrom(token, A.restaurant._id);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ categoriesCreated: 2, itemsCreated: 3, itemsSkipped: 1 });

    // Categories: the existing one is reused (same name, other case), the missing two are appended in the source's order.
    const cats = (await get(token, '/menu/categories')).body.items;
    expect(cats.map((c) => c.nameBn)).toEqual(['tea', 'ভাত', 'Empty']);
    expect(cats.map((c) => c.sortOrder)).toEqual([0, 1, 2]);
    const [tea, rice] = cats;

    const items = (await get(token, '/menu/items')).body.items;
    const named = (n) => items.find((i) => i.nameBn === n);
    expect(items).toHaveLength(5);

    // Merge only: the target's own items are untouched (the same-name item keeps ITS price).
    expect(named('MILK TEA')).toMatchObject({ price: 9_999, categoryId: tea.id });
    expect(items.filter((i) => i.nameBn.toLowerCase() === 'milk tea')).toHaveLength(1);
    expect(named('Lemon Tea')).toMatchObject({ price: 4_000, sortOrder: 1 });

    // Copied items keep their business fields; ids are new; the picture is gone.
    const biryani = named('বিরিয়ানি');
    expect(biryani).toMatchObject({ categoryId: rice.id, nameEn: 'Biryani', descriptionBn: 'কাচ্চি', price: 25_000, prepTimeMin: 20, tags: ['hot', 'spicy'], isAvailable: false, isActive: true, image: null });
    expect(biryani.variants.map((v) => ({ name: v.name, priceDelta: v.priceDelta }))).toEqual([
      { name: 'হাফ', priceDelta: -5_000 },
      { name: 'ফুল', priceDelta: 0 },
    ]);
    expect(biryani.allergens).toEqual(['milk', 'nuts']); // what a dish contains is part of the dish
    expect(biryani.stockQty).toBeNull(); // how many are left is not
    expect(named('পোলাও')).toMatchObject({ categoryId: rice.id, price: 18_000, isAvailable: true });
    expect(named('Black Tea')).toMatchObject({ categoryId: tea.id, price: 2_500, isActive: false, sortOrder: 2 }); // appended after the existing two tea items

    // The picture reference is not just hidden by the API: it is not stored at all.
    const target = await byRestaurant(A2.id);
    expect(target.items).toHaveLength(5);
    for (const doc of target.items) expect(doc.image).toBeUndefined();
    expect(JSON.stringify(target)).not.toContain('pic1');
    const sourceIds = new Set(sourceBefore.items.map((d) => String(d._id)));
    const sourceVariantIds = new Set(sourceBefore.items.flatMap((d) => (d.variants ?? []).map((v) => String(v._id))));
    for (const doc of target.items) {
      expect(sourceIds.has(String(doc._id))).toBe(false);
      for (const v of doc.variants ?? []) expect(sourceVariantIds.has(String(v._id))).toBe(false);
    }
    for (const c of target.categories) expect(sourceBefore.categories.some((s) => String(s._id) === String(c._id))).toBe(false);

    // The audit row: counts and the source name only.
    const rows = await auditRows('menu.copy');
    expect(rows).toHaveLength(1);
    expect(String(rows[0].restaurantId)).toBe(A2.id);
    expect(rows[0].after).toEqual({ fromName: 'alpha', categoriesCreated: 2, itemsCreated: 3, itemsSkipped: 1 });
    expect(keysDeep(rows[0].after).filter((k) => FORBIDDEN_KEY.test(k))).toEqual([]);

    // Copying again changes nothing: everything is already there.
    const again = await copyFrom(token, A.restaurant._id);
    expect(again.body).toEqual({ categoriesCreated: 0, itemsCreated: 0, itemsSkipped: 4 });
    expect((await get(token, '/menu/items')).body.items).toHaveLength(5);

    // The source menu is exactly as it was: nothing written into it, nothing lost, its picture still there.
    const sourceAfter = await byRestaurant(A.restaurant._id);
    expect(JSON.parse(JSON.stringify(sourceAfter))).toEqual(JSON.parse(JSON.stringify(sourceBefore)));
    expect(sourceAfter.items.find((d) => d.nameBn === 'বিরিয়ানি').image.publicId).toBe(`restoqr/${A.restaurant._id}/menu/pic1`);
  });

  test('cross-tenant: what is written lands only in the current outlet, never in the source or anywhere else', async () => {
    await seedSource();
    const bBefore = await byRestaurant(B.restaurant._id);
    const token = await seedTarget();
    await copyFrom(token, A.restaurant._id);

    const [source, target] = await Promise.all([byRestaurant(A.restaurant._id), byRestaurant(A2.id)]);
    expect(source.items).toHaveLength(4); // not 4 + copies
    expect(source.categories).toHaveLength(3);
    expect(source.items.some((d) => d.nameBn === 'Lemon Tea' || d.nameBn === 'MILK TEA')).toBe(false); // the target's own items never reach the source
    expect(source.categories.some((c) => c.nameBn === 'tea')).toBe(false);
    for (const d of [...target.items, ...target.categories]) expect(String(d.restaurantId)).toBe(A2.id);
    for (const d of [...source.items, ...source.categories]) expect(String(d.restaurantId)).toBe(String(A.restaurant._id));
    expect(await byRestaurant(B.restaurant._id)).toEqual(bBefore); // a third tenant is untouched
    expect(await byRestaurant(G.restaurant._id)).toEqual({ categories: [], items: [] });

    // And through the API, the source menu read as alpha's owner shows none of the target's own rows.
    const back = await switchTo(token, A.restaurant._id);
    const names = (await get(back.body.accessToken, '/menu/items')).body.items.map((i) => i.nameBn);
    expect(names).not.toContain('Lemon Tea');
    expect(names).not.toContain('MILK TEA');
  });

  test('copying from the current outlet is a 400, and nothing is written', async () => {
    await seedSource();
    const res = await copyFrom(A.owner.token, A.restaurant._id);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect((await byRestaurant(A.restaurant._id)).items).toHaveLength(4);
    expect(await auditRows('menu.copy')).toHaveLength(0);
  });

  test('a restaurant outside the group (other group, stand-alone, unknown, suspended sibling) is a plain 404', async () => {
    for (const from of [B.restaurant._id, B2.id, G.restaurant._id, GHOST]) {
      const res = await copyFrom(A.owner.token, from);
      expect([String(from), res.status]).toEqual([String(from), 404]);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
    expect((await copyFrom(B.owner.token, A.restaurant._id)).status).toBe(404); // beta's owner cannot read alpha's menu
    expect((await copyFrom(G.owner.token, A.restaurant._id)).status).toBe(404);

    await runUnscoped(() => Restaurant.updateOne({ _id: A2.id }, { subscriptionStatus: 'suspended' }));
    expect((await copyFrom(A.owner.token, A2.id)).status).toBe(404);
    expect(await auditRows('menu.copy')).toHaveLength(0);
  });

  test('a source with more than 500 items is a 400 and nothing is created', async () => {
    const catId = new mongoose.Types.ObjectId();
    const docs = Array.from({ length: 501 }, (_, i) => ({ restaurantId: oid(A2.id), categoryId: catId, nameBn: `item-${i}`, price: 100, isAvailable: true, isActive: true, sortOrder: i, variants: [], tags: [] }));
    await mongoose.connection.collection('categories').insertOne({ restaurantId: oid(A2.id), nameBn: 'Big', sortOrder: 0, isActive: true, _id: catId });
    await mongoose.connection.collection('menuitems').insertMany(docs);

    const res = await copyFrom(A.owner.token, A2.id);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await byRestaurant(A.restaurant._id)).toEqual({ categories: [], items: [] });
    expect(await auditRows('menu.copy')).toHaveLength(0);
  });

  test('exactly 500 items still copy', async () => {
    const catId = new mongoose.Types.ObjectId();
    const docs = Array.from({ length: 500 }, (_, i) => ({ restaurantId: oid(A2.id), categoryId: catId, nameBn: `item-${i}`, price: 100, isAvailable: true, isActive: true, sortOrder: i, variants: [], tags: [] }));
    await mongoose.connection.collection('categories').insertOne({ restaurantId: oid(A2.id), nameBn: 'Big', sortOrder: 0, isActive: true, _id: catId });
    await mongoose.connection.collection('menuitems').insertMany(docs);

    const res = await copyFrom(A.owner.token, A2.id);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ categoriesCreated: 1, itemsCreated: 500, itemsSkipped: 0 });
    expect((await byRestaurant(A.restaurant._id)).items).toHaveLength(500);
  });

  test('a malformed body is a 400', async () => {
    for (const body of [{}, { fromRestaurantId: 'x' }, { fromRestaurantId: 7 }]) {
      const res = await post(A.owner.token, '/outlets/copy-menu', body);
      expect(res.status).toBe(400);
    }
  });
});

describe('the mappers expose only what they should', () => {
  const doc = () =>
    new Restaurant({ name: 'ডেমো', slug: 'demo-x', phone: '01700000000', address: 'Dhaka', plan: 'qr_kitchen', subscriptionStatus: 'past_due', paidUntil: new Date('2026-12-31T00:00:00Z'), groupId: new mongoose.Types.ObjectId() });

  test('toOutletSummary is an allowlist: no group id, plan, phone, address or settings', () => {
    const r = doc();
    const dto = toOutletSummary(r, r._id);
    expect(Object.keys(dto).sort()).toEqual(['id', 'isCurrent', 'name', 'paidUntil', 'slug', 'subscriptionStatus']);
    expect(dto).toMatchObject({ isCurrent: true, subscriptionStatus: 'past_due' });
    expect(toOutletSummary(r, new mongoose.Types.ObjectId()).isCurrent).toBe(false);
    expect(JSON.stringify(dto)).not.toMatch(/groupId|qr_kitchen|01700000000|Dhaka/);
  });

  test("toOutletToday carries the sales numbers and nothing of the restaurant's other fields", () => {
    const r = doc();
    const dto = toOutletToday(r, { orders: 2, gross: 300, refunds: 50, net: 250, subtotal: 1, vat: 2, byDay: [] }, 4);
    expect(dto).toEqual({ id: String(r._id), name: 'ডেমো', orders: 2, gross: 300, refunds: 50, net: 250, openTables: 4 });
  });

  test('toSuperRestaurantDetail names the group and the siblings (id, name, slug only)', () => {
    const r = doc();
    const sibling = { _id: new mongoose.Types.ObjectId(), name: 'S', slug: 'sib', plan: 'free', groupId: r.groupId, phone: '017' };
    const dto = toSuperRestaurantDetail(r, [sibling]);
    expect(dto.groupId).toBe(String(r.groupId));
    expect(dto.outlets).toEqual([{ id: String(sibling._id), name: 'S', slug: 'sib' }]);
    expect(toSuperRestaurantDetail(new Restaurant({ name: 'x', slug: 'xyz' })).groupId).toBeNull();
  });

  test('toPublicUser says isGroupOwner, and never the group id itself', () => {
    const groupId = new mongoose.Types.ObjectId();
    const owner = toPublicUser(new User({ name: 'O', email: 'o@x.test', role: 'owner', restaurantId: new mongoose.Types.ObjectId(), groupId, passwordHash: '$2a$04$hash' }));
    expect(owner.isGroupOwner).toBe(true);
    expect(Object.keys(owner)).not.toContain('groupId');
    expect(JSON.stringify(owner)).not.toContain(String(groupId));
    // Only an OWNER with a group is a group owner; a plain object without the field is not.
    expect(toPublicUser({ _id: 'a', name: 'M', role: 'manager', groupId }).isGroupOwner).toBe(false);
    expect(toPublicUser({ _id: 'a', name: 'O', role: 'owner' }).isGroupOwner).toBe(false);
    expect(keysDeep(owner).filter((k) => FORBIDDEN_KEY.test(k))).toEqual([]);
  });
});
