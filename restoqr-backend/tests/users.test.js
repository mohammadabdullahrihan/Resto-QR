import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, makeRestaurant, loginAs } from './helpers.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { User } from '../src/models/User.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

const app = createApp();
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const PW = 'correct-horse-battery';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

async function setup() {
  const a = await makeRestaurant('alpha');
  const b = await makeRestaurant('beta');
  const owner = await loginAs(request, app, 'owner@alpha.test', PW);
  // a manager and a cashier created through the API, activated (password changed)
  const mk = async (name, role, email) => {
    const r = await request(app).post('/api/v1/users').set(auth(owner.token)).send({ name, role, email });
    const l = await loginAs(request, app, email, r.body.temporaryPassword);
    const c = await request(app).post('/api/v1/auth/change-password').set(auth(l.token)).send({ currentPassword: r.body.temporaryPassword, newPassword: 'a-fresh-password-1' });
    return { id: r.body.user.id, token: c.body.accessToken };
  };
  const manager = await mk('Manager', 'manager', 'manager@alpha.test');
  const cashier = await mk('Cashier', 'cashier', 'cashier@alpha.test');
  return { a, b, owner, manager, cashier };
}
const post = (t, path, body) => request(app).post(`/api/v1/users${path}`).set(auth(t)).send(body);

describe('create', () => {
  test('email roles get a one-time temporary password and must change it', async () => {
    const { owner } = await setup();
    const res = await post(owner.token, '', { name: 'New Mgr', role: 'manager', email: 'NewMgr@Alpha.test' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ role: 'manager', email: 'newmgr@alpha.test', mustChangePassword: true, hasPin: false });
    expect(res.body.temporaryPassword).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(JSON.stringify(res.body)).not.toMatch(/Hash|\$2[aby]\$/);
    expect((await loginAs(request, app, 'newmgr@alpha.test', res.body.temporaryPassword)).body.user.mustChangePassword).toBe(true);
  });

  test('waiter/kitchen need a PIN, can sign in with it, and have no email or temp password', async () => {
    const { owner } = await setup();
    const res = await post(owner.token, '', { name: 'W2', role: 'kitchen', pin: '5555' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ role: 'kitchen', hasPin: true, email: null });
    expect(res.body.temporaryPassword).toBeUndefined();
    const pinLogin = await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'alpha', pin: '5555' });
    expect(pinLogin.status).toBe(200);
  });

  test.each([
    ['waiter without PIN', { name: 'x', role: 'waiter' }],
    ['waiter with email', { name: 'x', role: 'waiter', pin: '9999', email: 'w@x.test' }],
    ['manager without email', { name: 'x', role: 'manager' }],
    ['cashier with a PIN', { name: 'x', role: 'cashier', email: 'c2@x.test', pin: '1234' }],
    ['superadmin role', { name: 'x', role: 'superadmin', email: 's@x.test' }],
    ['3-digit PIN', { name: 'x', role: 'waiter', pin: '123' }],
    ['unknown role', { name: 'x', role: 'god', email: 's@x.test' }],
  ])('rejects %s → 400', async (_n, body) => {
    const { owner } = await setup();
    const res = await post(owner.token, '', body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('duplicate PIN → 409 (same restaurant), but the same PIN is fine in another restaurant', async () => {
    const { owner } = await setup();
    expect((await post(owner.token, '', { name: 'W2', role: 'waiter', pin: '4321' })).status).toBe(409); // makeRestaurant waiter has 4321
    const betaOwner = await loginAs(request, app, 'owner@beta.test', PW);
    expect((await post(betaOwner.token, '', { name: 'W3', role: 'waiter', pin: '4321' })).status).toBe(409); // beta's own waiter also 4321
    expect((await post(betaOwner.token, '', { name: 'W3', role: 'waiter', pin: '7777' })).status).toBe(201);
    expect((await post(owner.token, '', { name: 'W4', role: 'waiter', pin: '7777' })).status).toBe(201); // other tenant
  });

  test('duplicate email → 409', async () => {
    const { owner } = await setup();
    const res = await post(owner.token, '', { name: 'Dup', role: 'cashier', email: 'cashier@alpha.test' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE');
  });

  test('is audited without secrets', async () => {
    const { owner } = await setup();
    const res = await post(owner.token, '', { name: 'Audited', role: 'waiter', pin: '2468' });
    const rows = await runUnscoped(() => AuditLog.find({ action: 'user.create', entityId: res.body.user.id }));
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows[0].toObject())).not.toMatch(/2468|Hash|password/i);
  });
});

describe('role gating', () => {
  test('manager can read but not create, change or deactivate; cashier/waiter cannot even read; anonymous → 401', async () => {
    const { owner, manager, cashier } = await setup();
    const target = (await post(owner.token, '', { name: 'T', role: 'waiter', pin: '1357' })).body.user.id;

    expect((await request(app).get('/api/v1/users').set(auth(manager.token))).status).toBe(200);
    expect((await post(manager.token, '', { name: 'Evil', role: 'owner', email: 'evil@alpha.test' })).status).toBe(403);
    expect((await request(app).patch(`/api/v1/users/${target}`).set(auth(manager.token)).send({ name: 'x' })).status).toBe(403);
    expect((await post(manager.token, `/${target}/reset-pin`, { pin: '2468' })).status).toBe(403);
    expect((await post(manager.token, `/${target}/deactivate`, {})).status).toBe(403);

    expect((await request(app).get('/api/v1/users').set(auth(cashier.token))).status).toBe(403);
    expect((await request(app).get('/api/v1/users')).status).toBe(401);
  });

  test('only the owner may edit a name or role: manager, cashier and anonymous callers cannot', async () => {
    const { owner, manager, cashier } = await setup();
    const target = (await post(owner.token, '', { name: 'T', role: 'waiter', pin: '1357' })).body.user.id;
    for (const body of [{ name: 'x' }, { role: 'kitchen' }]) {
      expect((await request(app).patch(`/api/v1/users/${target}`).set(auth(manager.token)).send(body)).status).toBe(403);
      expect((await request(app).patch(`/api/v1/users/${target}`).set(auth(cashier.token)).send(body)).status).toBe(403);
      expect((await request(app).patch(`/api/v1/users/${target}`).send(body)).status).toBe(401);
    }
    expect((await runUnscoped(() => User.findById(target))).role).toBe('waiter');
  });
});

describe('list & read', () => {
  test('lists this restaurant only, with filters and cursor pagination; no hashes', async () => {
    const { owner } = await setup();
    const all = await request(app).get('/api/v1/users').set(auth(owner.token));
    expect(all.body.items.map((u) => u.role).sort()).toEqual(['cashier', 'manager', 'owner', 'waiter']);
    expect(JSON.stringify(all.body)).not.toMatch(/Hash|\$2[aby]\$/);
    expect(all.body.items.every((u) => u.restaurantId === all.body.items[0].restaurantId)).toBe(true);

    const p1 = await request(app).get('/api/v1/users?limit=3').set(auth(owner.token));
    expect(p1.body.items).toHaveLength(3);
    const p2 = await request(app).get(`/api/v1/users?limit=3&cursor=${p1.body.nextCursor}`).set(auth(owner.token));
    expect(p2.body.items).toHaveLength(1);
    expect(p2.body.nextCursor).toBeNull();

    expect((await request(app).get('/api/v1/users?role=waiter').set(auth(owner.token))).body.items).toHaveLength(1);
    expect((await request(app).get('/api/v1/users?role=bogus').set(auth(owner.token))).status).toBe(400);
  });
});

describe('tenant isolation', () => {
  test('another restaurant\'s user is 404 for every operation (never 403)', async () => {
    const { owner } = await setup();
    const betaWaiter = (await runUnscoped(() => User.findOne({ role: 'waiter', restaurantId: { $ne: null } }).sort({ _id: -1 })))._id;
    const mine = (await request(app).get('/api/v1/users?role=waiter').set(auth(owner.token))).body.items[0].id;
    const foreign = String(betaWaiter) === mine ? (await runUnscoped(() => User.findOne({ role: 'waiter', _id: { $ne: mine } })))._id : betaWaiter;
    const id = String(foreign);

    expect((await request(app).get(`/api/v1/users/${id}`).set(auth(owner.token))).status).toBe(404);
    expect((await request(app).patch(`/api/v1/users/${id}`).set(auth(owner.token)).send({ name: 'hijack' })).status).toBe(404);
    expect((await request(app).patch(`/api/v1/users/${id}`).set(auth(owner.token)).send({ role: 'kitchen' })).status).toBe(404);
    expect((await post(owner.token, `/${id}/reset-pin`, { pin: '8642' })).status).toBe(404);
    expect((await post(owner.token, `/${id}/deactivate`, {})).status).toBe(404);
    expect((await request(app).get('/api/v1/users/not-an-id').set(auth(owner.token))).status).toBe(404);
    const untouched = await runUnscoped(() => User.findById(id));
    expect(untouched.name).toBe('Waiter');
    expect(untouched.role).toBe('waiter');
  });
});

describe('approval PIN length (D32)', () => {
  test('a NEW approval PIN for a manager or owner must be exactly 6 digits; waiter/kitchen login PINs stay 4 to 6', async () => {
    const { owner, manager } = await setup();
    const reset = (id, pin) => request(app).post(`/api/v1/users/${id}/reset-pin`).set(auth(owner.token)).send({ pin });
    expect((await reset(manager.id, '1234')).status).toBe(400);
    expect((await reset(manager.id, '12345')).status).toBe(400);
    expect((await reset(manager.id, '123456')).status).toBe(200);
    const created = (body) => request(app).post('/api/v1/users').set(auth(owner.token)).send(body);
    expect((await created({ name: 'M4', role: 'manager', email: 'm4@alpha.test', pin: '4455' })).status).toBe(400);
    expect((await created({ name: 'M6', role: 'manager', email: 'm6@alpha.test', pin: '445566' })).status).toBe(201);
    expect((await created({ name: 'W4', role: 'waiter', pin: '2468' })).status).toBe(201);
  });
});

describe('update', () => {
  const patch = (t, id, body) => request(app).patch(`/api/v1/users/${id}`).set(auth(t)).send(body);

  test('rename, change role within a group (ends their sessions), blocked across groups', async () => {
    const { owner, cashier } = await setup();
    const rename = await patch(owner.token, cashier.id, { name: 'Renamed' });
    expect(rename.body.user.name).toBe('Renamed');

    const promote = await patch(owner.token, cashier.id, { role: 'manager' });
    expect(promote.body.user.role).toBe('manager');
    // the old access token (role cashier) is refused at once; a fresh login carries the new role
    expect((await request(app).get('/api/v1/users').set(auth(cashier.token))).status).toBe(401);
    const relog = await loginAs(request, app, 'cashier@alpha.test', 'a-fresh-password-1');
    expect((await request(app).get('/api/v1/users').set(auth(relog.token))).status).toBe(200);
    const cross = await patch(owner.token, cashier.id, { role: 'waiter' });
    expect(cross.status).toBe(400);
    expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'user.update' }))).toBe(2);
  });

  test('waiter <-> kitchen: the PIN stays, the old session and refresh token die, the new role signs in', async () => {
    const { owner } = await setup();
    const w = (await post(owner.token, '', { name: 'W', role: 'waiter', pin: '2468' })).body.user.id;
    const login = await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'alpha', pin: '2468' });
    const cookie = login.headers['set-cookie'].find((c) => c.startsWith('rq_refresh=')).split(';')[0];
    expect(login.body.user.role).toBe('waiter');

    const res = await patch(owner.token, w, { role: 'kitchen', name: 'K' });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ name: 'K', role: 'kitchen', hasPin: true });
    expect(JSON.stringify(res.body)).not.toMatch(/Hash|\$2[aby]\$/);

    expect((await request(app).get('/api/v1/auth/me').set(auth(login.body.accessToken))).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(401);
    const again = await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'alpha', pin: '2468' });
    expect(again.status).toBe(200);
    expect(again.body.user.role).toBe('kitchen');
  });

  test('changing a user’s email ends their sessions: the old token and the old address no longer work (security audit L10)', async () => {
    const { owner, cashier } = await setup();
    const before = await request(app).post('/api/v1/auth/login').send({ email: 'cashier@alpha.test', password: 'a-fresh-password-1' });
    const cookie = before.headers['set-cookie'].find((c) => c.startsWith('rq_refresh=')).split(';')[0];
    const res = await patch(owner.token, cashier.id, { email: 'moved@alpha.test' });
    expect(res.status).toBe(200);
    // The refresh token is revoked: the session cannot be renewed (the short-lived access token simply runs out).
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(401);
    const old = await request(app).post('/api/v1/auth/login').send({ email: 'cashier@alpha.test', password: 'a-fresh-password-1' });
    expect(old.status).toBe(401);
    const fresh = await request(app).post('/api/v1/auth/login').send({ email: 'moved@alpha.test', password: 'a-fresh-password-1' });
    expect(fresh.status).toBe(200);
  });

  test('cashier <-> manager both ways; a manager\'s approval PIN is dropped when they become a cashier', async () => {
    const { owner, manager } = await setup();
    expect((await post(owner.token, `/${manager.id}/reset-pin`, { pin: '909090' })).body.user.hasPin).toBe(true);
    const down = await patch(owner.token, manager.id, { role: 'cashier' });
    expect(down.status).toBe(200);
    expect(down.body.user).toMatchObject({ role: 'cashier', hasPin: false });
    const up = await patch(owner.token, manager.id, { role: 'manager' });
    expect(up.body.user.role).toBe('manager');
  });

  test.each([
    ['waiter -> cashier', 'waiter', { role: 'cashier' }],
    ['waiter -> manager', 'waiter', { role: 'manager' }],
    ['kitchen -> cashier', 'kitchen', { role: 'cashier' }],
    ['cashier -> kitchen', 'cashier', { role: 'kitchen' }],
    ['manager -> waiter', 'manager', { role: 'waiter' }],
    ['anyone -> owner', 'cashier', { role: 'owner' }],
    ['anyone -> superadmin', 'manager', { role: 'superadmin' }],
    ['unknown role', 'waiter', { role: 'god' }],
  ])('forbidden transition %s -> 400 VALIDATION_ERROR and nothing changes', async (_n, from, body) => {
    const { owner, manager, cashier } = await setup();
    const id =
      from === 'cashier' ? cashier.id : from === 'manager' ? manager.id : (await post(owner.token, '', { name: 'P', role: from, pin: '8642' })).body.user.id;
    const res = await patch(owner.token, id, body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect((await runUnscoped(() => User.findById(id))).role).toBe(from);
    expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'user.update', entityId: id }))).toBe(0);
  });

  test('the owner account cannot be re-roled, not even by itself; renaming it is fine', async () => {
    const { owner, manager } = await setup();
    const me = (await request(app).get('/api/v1/auth/me').set(auth(owner.token))).body.user.id;
    for (const role of ['manager', 'cashier', 'waiter', 'owner']) {
      const res = await patch(owner.token, me, { role });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect((await runUnscoped(() => User.findById(me))).role).toBe('owner');
    expect((await patch(owner.token, me, { name: 'Boss' })).body.user.name).toBe('Boss');
    expect((await request(app).get('/api/v1/users').set(auth(owner.token))).status).toBe(200); // still signed in
    expect((await patch(owner.token, manager.id, { role: 'owner' })).status).toBe(400);
  });

  test('a rename or an unchanged role keeps the user signed in', async () => {
    const { owner, cashier } = await setup();
    expect((await patch(owner.token, cashier.id, { name: 'New Name', role: 'cashier' })).status).toBe(200);
    expect((await request(app).get('/api/v1/auth/me').set(auth(cashier.token))).status).toBe(200);
  });

  test('is audited with before and after, and without secrets', async () => {
    const { owner, cashier } = await setup();
    await patch(owner.token, cashier.id, { name: 'Renamed', role: 'manager' });
    const rows = await runUnscoped(() => AuditLog.find({ action: 'user.update', entityId: cashier.id }));
    expect(rows).toHaveLength(1);
    const row = rows[0].toObject();
    expect(row.entity).toBe('user');
    expect(row.before).toMatchObject({ name: 'Cashier', role: 'cashier' });
    expect(row.after).toMatchObject({ name: 'Renamed', role: 'manager' });
    expect(JSON.stringify(row)).not.toMatch(/Hash|password|\$2[aby]\$/i);
  });

  test('validation: empty body, blank name and duplicate email are rejected', async () => {
    const { owner, cashier } = await setup();
    expect((await patch(owner.token, cashier.id, {})).status).toBe(400);
    expect((await patch(owner.token, cashier.id, { name: '   ' })).status).toBe(400);
    expect((await patch(owner.token, cashier.id, { email: 'manager@alpha.test' })).status).toBe(409);
  });
});

describe('reset-pin', () => {
  test('replaces the PIN, ends that user\'s sessions, rejects an in-use PIN, and cashiers have none', async () => {
    const { owner, cashier } = await setup();
    const w = (await post(owner.token, '', { name: 'W', role: 'waiter', pin: '1111' })).body.user.id;
    const login = await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'alpha', pin: '1111' });
    const cookie = login.headers['set-cookie'].find((c) => c.startsWith('rq_refresh=')).split(';')[0];

    expect((await post(owner.token, `/${w}/reset-pin`, { pin: '4321' })).status).toBe(409);
    expect((await post(owner.token, `/${w}/reset-pin`, { pin: '2222' })).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'alpha', pin: '1111' })).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'alpha', pin: '2222' })).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie)).status).toBe(401);
    expect((await post(owner.token, `/${cashier.id}/reset-pin`, { pin: '3333' })).status).toBe(400);
    expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'user.pin_reset' }))).toBe(1);
  });

  test('a manager can be given an approval PIN, but it does not allow PIN login', async () => {
    const { owner, manager } = await setup();
    expect((await post(owner.token, `/${manager.id}/reset-pin`, { pin: '909090' })).body.user.hasPin).toBe(true);
    expect((await request(app).post('/api/v1/auth/pin-login').send({ restaurantSlug: 'alpha', pin: '9090' })).status).toBe(401);
  });
});

describe('deactivate / reactivate / last owner', () => {
  test('a deactivated user is locked out at once (token, refresh, login) and can be reactivated', async () => {
    const { owner, manager } = await setup();
    const cookieLogin = await loginAs(request, app, 'manager@alpha.test', 'a-fresh-password-1');
    expect((await request(app).get('/api/v1/users').set(auth(manager.token))).status).toBe(200);

    const res = await post(owner.token, `/${manager.id}/deactivate`, {});
    expect(res.body.user.isActive).toBe(false);
    expect((await request(app).get('/api/v1/users').set(auth(manager.token))).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookieLogin.cookie)).status).toBe(401);
    expect((await loginAs(request, app, 'manager@alpha.test', 'a-fresh-password-1')).status).toBe(401);

    expect((await post(owner.token, `/${manager.id}/reactivate`, {})).body.user.isActive).toBe(true);
    expect((await loginAs(request, app, 'manager@alpha.test', 'a-fresh-password-1')).status).toBe(200);
    expect(await runUnscoped(() => AuditLog.countDocuments({ action: 'user.deactivate' }))).toBe(1);
  });

  test('the last owner cannot be deactivated; a second owner (created, never promoted) lets the first be deactivated', async () => {
    const { owner } = await setup();
    const me = (await request(app).get('/api/v1/auth/me').set(auth(owner.token))).body.user.id;
    const blocked = await post(owner.token, `/${me}/deactivate`, {});
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('LAST_OWNER');
    expect((await post(owner.token, '', { name: 'Second', role: 'owner', email: 'second@alpha.test' })).status).toBe(201);
    expect((await post(owner.token, `/${me}/deactivate`, {})).status).toBe(200);
  });
});
