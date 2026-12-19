import request from 'supertest';
import mongoose from '../src/config/mongoose.js';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, makeWorld, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD, bearer } from './helpers.js';

const app = createApp();
beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

const api = (t, path, method = 'get', body) => request(app)[method](`/api/v1${path}`).set(bearer(t)).send(body);
const oid = () => new mongoose.Types.ObjectId();
const row = (restaurantId, over) => ({ restaurantId, actorId: oid(), action: 'order.reject', entity: 'order', entityId: oid(), ip: '10.0.0.1', createdAt: new Date(), ...over });
const put = (docs) => mongoose.connection.collection('auditlogs').insertMany(docs);

async function setup() {
  const w = await makeWorld(request, app, 'alpha');
  const other = await makeWorld(request, app, 'beta');
  return { w, other, tok: { owner: w.owner.token, manager: w.manager.token, cashier: w.cashier.token, waiter: w.waiter.token, kitchen: w.kitchen.token } };
}

describe('GET /audit', () => {
  test('manager and owner read their own restaurant\'s trail, newest first, with the actor\'s name', async () => {
    const { w, other, tok } = await setup();
    await api(tok.owner, `/users/${w.waiter.id}`, 'patch', { name: 'Rahim' }); // a real audited action
    await put([row(other.restaurant._id, { action: 'menu.item.delete' })]);
    for (const t of [tok.owner, tok.manager]) {
      const res = await api(t, '/audit');
      expect(res.status).toBe(200);
      const actions = res.body.items.map((i) => i.action);
      expect(actions).toContain('user.update');
      expect(actions).not.toContain('menu.item.delete'); // the other restaurant's row
    }
    const [first] = (await api(tok.owner, '/audit')).body.items;
    expect(first).toMatchObject({ action: 'user.update', actorId: w.owner.id, actorName: expect.any(String), actorRole: 'owner', entity: 'user' });
    expect(first.before).toMatchObject({ name: expect.any(String) });
    expect(first.after).toMatchObject({ name: 'Rahim' });
  });

  test('cashier, waiter, kitchen and anonymous are refused', async () => {
    const { tok } = await setup();
    for (const t of [tok.cashier, tok.waiter, tok.kitchen]) expect((await api(t, '/audit')).status).toBe(403);
    expect((await request(app).get('/api/v1/audit')).status).toBe(401);
  });

  test('filters by action and by actor', async () => {
    const { w, tok } = await setup();
    const a = oid();
    const b = oid();
    const r = w.restaurant._id;
    await put([row(r, { action: 'order.reject', actorId: a }), row(r, { action: 'refund.approve', actorId: b }), row(r, { action: 'refund.approve', actorId: a })]);
    const byAction = (await api(tok.owner, '/audit?action=refund.approve')).body.items;
    expect(byAction).toHaveLength(2);
    expect(byAction.every((i) => i.action === 'refund.approve')).toBe(true);
    const byActor = (await api(tok.owner, `/audit?actorId=${a}`)).body.items;
    expect(byActor.map((i) => i.action).sort()).toEqual(['order.reject', 'refund.approve']);
    expect((await api(tok.owner, `/audit?actorId=${a}&action=refund.approve`)).body.items).toHaveLength(1);
    expect(byActor[0].actorName).toBeNull(); // user no longer exists: still listed
  });

  test('filters by Dhaka day range; the midnight boundary belongs to the new day', async () => {
    const { w, tok } = await setup();
    const r = w.restaurant._id;
    await put([
      row(r, { createdAt: new Date('2026-12-18T17:59:59.999Z'), action: 'order.reject' }), // Dec 18 23:59:59.999 Dhaka
      row(r, { createdAt: new Date('2026-12-18T18:00:00.000Z'), action: 'order.cancel' }), // Dec 19 00:00:00.000
      row(r, { createdAt: new Date('2026-12-19T17:59:59.999Z'), action: 'refund.deny' }), // Dec 19 23:59:59.999
      row(r, { createdAt: new Date('2026-12-19T18:00:00.000Z'), action: 'refund.request' }), // Dec 20
    ]);
    const mine = ['order.reject', 'order.cancel', 'refund.deny', 'refund.request']; // setup writes a few real rows of its own
    const day = async (q) => (await api(tok.owner, `/audit?${q}&limit=100`)).body.items.map((i) => i.action).filter((a) => mine.includes(a)).sort();
    expect(await day('from=2026-12-19&to=2026-12-19')).toEqual(['order.cancel', 'refund.deny']);
    expect(await day('from=2026-12-19')).toEqual(['order.cancel', 'refund.deny']);
    expect(await day('from=2026-12-18&to=2026-12-18')).toEqual(['order.reject']);
    expect(await day('to=2026-12-18')).toEqual(['order.reject']);
    expect(await day('from=2026-12-18&to=2026-12-20')).toEqual([...mine].sort());
  });

  test('paginates with a cursor, newest first, without gaps or repeats', async () => {
    const { w, tok } = await setup();
    const r = w.restaurant._id;
    await put(Array.from({ length: 7 }, (_, i) => row(r, { action: 'order.cancel', createdAt: new Date(Date.UTC(2026, 11, 1, 0, i)) })));
    const seen = [];
    let cursor = '';
    for (let page = 0; page < 5; page++) {
      const res = await api(tok.owner, `/audit?action=order.cancel&limit=3${cursor}`);
      seen.push(...res.body.items.map((i) => i.id));
      if (!res.body.nextCursor) break;
      cursor = `&cursor=${res.body.nextCursor}`;
    }
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
    expect(seen).toEqual([...seen].sort().reverse()); // ids only grow with time: newest first
  });

  test('bad queries are 400: unknown action, bad id, bad days, backwards or over-long range, bad limit', async () => {
    const { tok } = await setup();
    for (const q of ['action=hack', 'actorId=nope', 'from=2026-02-30', 'from=2026-12-19&to=2026-12-18', 'from=2025-12-30&to=2026-12-31', 'limit=0', 'limit=101', 'cursor=zzz']) {
      expect([q, (await api(tok.owner, `/audit?${q}`)).status]).toEqual([q, 400]);
    }
  });

  test('never exposes hashes, tokens or PINs, even if one is stored in an audit row', async () => {
    const { w, tok } = await setup();
    await put([row(w.restaurant._id, { action: 'user.update', before: { name: 'A', pinHash: '$2b$10$secret', nested: { passwordHash: 'x', refreshToken: 'y', ok: 1 } }, after: { name: 'B', totpSecret: 'z', list: [{ pin: '1234', keep: true }] } })]);
    const res = await api(tok.owner, '/audit?action=user.update');
    const entry = res.body.items.find((i) => i.after?.name === 'B');
    expect(entry.before).toEqual({ name: 'A', nested: { ok: 1 } });
    expect(entry.after).toEqual({ name: 'B', list: [{ keep: true }] });
    expect(JSON.stringify(res.body)).not.toMatch(/\$2b\$|pinHash|passwordHash|totpSecret|refreshToken/);
  });

  test('platform rows (no restaurant) and other tenants never appear', async () => {
    const { other, tok } = await setup();
    await makeSuperadmin();
    const sup = await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD);
    await api(sup.token, `/super/restaurants/${other.restaurant._id}/suspend`, 'patch'); // writes a platform audit row
    const mine = (await api(tok.owner, '/audit?limit=100')).body.items;
    expect(mine.map((i) => i.action)).not.toContain('restaurant.suspend');
    expect(mine.every((i) => i.actorId !== sup.user?.id)).toBe(true);
  });
});
