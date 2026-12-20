import http from 'node:http';
import { jest } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { initSockets, getIo } from '../src/sockets/index.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';
import { Call } from '../src/models/Call.js';
import { Table } from '../src/models/Table.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

const app = createApp();
beforeAll(async () => {
  await startDb();
  await Call.init();
  initSockets(http.createServer());
});
afterAll(async () => {
  getIo()?.close();
  await stopDb();
});
beforeEach(clearDb);
afterEach(() => jest.restoreAllMocks());

const api = (t, method, path, body) => request(app)[method](`/api/v1${path}`).set(bearer(t)).send(body);

async function setup(slug = 'alpha') {
  const w = await makeWorld(request, app, slug);
  const table = (await api(w.owner.token, 'post', '/tables', { label: '৫' })).body.table;
  const t2 = (await api(w.owner.token, 'post', '/tables', { label: '৬' })).body.table;
  const session = async (t) => (await request(app).get(`/api/v1/public/r/${slug}/t/${t.qrToken}`)).body.sessionToken;
  const call = async (token, type = 'waiter') => request(app).post('/api/v1/public/calls').set(bearer(token)).send({ type });
  return { w, table, t2, session, call, tok: { owner: w.owner.token, manager: w.manager.token, cashier: w.cashier.token, waiter: w.waiter.token, kitchen: w.kitchen.token } };
}

describe('POST /public/calls', () => {
  test('a customer calls the waiter; waiters get call:new with the table label', async () => {
    const s = await setup();
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    const res = await s.call(await s.session(s.table), 'waiter');
    expect(res.status).toBe(201);
    expect(res.body.call).toMatchObject({ type: 'waiter', id: expect.any(String), at: expect.any(String) });
    const ev = spy.mock.calls.find(([p]) => p.data[0] === 'call:new');
    expect(ev[0].data[1]).toMatchObject({ id: res.body.call.id, tableId: s.table.id, tableLabel: '৫', type: 'waiter' });
    expect([...ev[1].rooms]).toEqual([`r:${s.w.restaurant._id}:waiters`]);
    expect(await runUnscoped(() => Call.countDocuments({ status: 'open' }))).toBe(1);
  });

  test('60-second cooldown per table AND type; other types and tables are unaffected', async () => {
    const s = await setup();
    const token = await s.session(s.table);
    expect((await s.call(token, 'waiter')).status).toBe(201);
    const again = await s.call(token, 'waiter');
    expect(again.status).toBe(429);
    expect(again.body.error).toMatchObject({ code: 'RATE_LIMITED', details: { retryAfterSeconds: expect.any(Number) } });
    expect(again.body.error.details.retryAfterSeconds).toBeLessThanOrEqual(60);
    expect((await s.call(token, 'bill')).status).toBe(201); // different type
    expect((await s.call(await s.session(s.t2), 'waiter')).status).toBe(201); // different table
    expect(await runUnscoped(() => Call.countDocuments())).toBe(3);
  });

  test('after the cooldown the customer can call again', async () => {
    const s = await setup();
    const token = await s.session(s.table);
    await s.call(token, 'waiter');
    // The cooldown is claimed on the table (lastCallAt), so time travel means moving that back.
    await runUnscoped(() => Table.collection.updateMany({}, { $set: { 'lastCallAt.waiter': new Date(Date.now() - 61_000) } }));
    expect((await s.call(token, 'waiter')).status).toBe(201);
  });

  test.each([[{}], [{ type: 'pizza' }], [{ type: 'waiter', tableId: 'x' }], [{ type: 'waiter', status: 'handled' }]])('bad body %j → 400', async (body) => {
    const s = await setup();
    const res = await request(app).post('/api/v1/public/calls').set(bearer(await s.session(s.table))).send(body);
    expect(res.status).toBe(400);
  });

  test('needs a table token (401); a deactivated table can no longer call', async () => {
    const s = await setup();
    expect((await request(app).post('/api/v1/public/calls').send({ type: 'waiter' })).status).toBe(401);
    expect((await s.call(s.tok.owner)).status).toBe(401);
    const token = await s.session(s.table);
    await api(s.tok.owner, 'patch', `/tables/${s.table.id}`, { isActive: false });
    expect((await s.call(token)).status).toBe(401);
  });
});

describe('GET /calls and PATCH /calls/:id/handle', () => {
  test('staff list open calls oldest first with the table label; handled ones move to the other list', async () => {
    const s = await setup();
    const c1 = (await s.call(await s.session(s.table), 'waiter')).body.call;
    const c2 = (await s.call(await s.session(s.t2), 'bill')).body.call;
    const open = (await api(s.tok.waiter, 'get', '/calls')).body.items;
    expect(open.map((c) => [c.id, c.tableLabel, c.type, c.status])).toEqual([[c1.id, '৫', 'waiter', 'open'], [c2.id, '৬', 'bill', 'open']]);

    const handled = await api(s.tok.waiter, 'patch', `/calls/${c1.id}/handle`);
    expect(handled.status).toBe(200);
    expect(handled.body.call).toMatchObject({ id: c1.id, status: 'handled', handledAt: expect.any(String), tableLabel: '৫' });
    expect((await api(s.tok.waiter, 'get', '/calls')).body.items.map((c) => c.id)).toEqual([c2.id]);
    expect((await api(s.tok.waiter, 'get', '/calls?status=handled')).body.items.map((c) => c.id)).toEqual([c1.id]);
    const row = await runUnscoped(() => Call.findById(c1.id));
    expect(String(row.handledBy)).toBe(s.w.waiter.id);
  });

  test('handling is idempotent: the first handler stays and the event is sent once', async () => {
    const s = await setup();
    const c = (await s.call(await s.session(s.table))).body.call;
    const spy = jest.spyOn(getIo().of('/').adapter, 'broadcast');
    const [a, b] = await Promise.all([api(s.tok.waiter, 'patch', `/calls/${c.id}/handle`), api(s.tok.manager, 'patch', `/calls/${c.id}/handle`)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(spy.mock.calls.filter(([p]) => p.data[0] === 'call:handled')).toHaveLength(1);
    const handler = String((await runUnscoped(() => Call.findById(c.id))).handledBy);
    expect([s.w.waiter.id, s.w.manager.id]).toContain(handler);
    expect((await api(s.tok.cashier, 'patch', `/calls/${c.id}/handle`)).body.call.status).toBe('handled');
  });

  test('owner, manager, waiter and cashier may use it; kitchen may not; anonymous 401', async () => {
    const s = await setup();
    const c = (await s.call(await s.session(s.table))).body.call;
    for (const r of ['owner', 'manager', 'waiter', 'cashier']) expect((await api(s.tok[r], 'get', '/calls')).status).toBe(200);
    expect((await api(s.tok.kitchen, 'get', '/calls')).status).toBe(403);
    expect((await api(s.tok.kitchen, 'patch', `/calls/${c.id}/handle`)).status).toBe(403);
    expect((await request(app).get('/api/v1/calls')).status).toBe(401);
    expect((await api(s.tok.waiter, 'get', '/calls?status=weird')).status).toBe(400);
  });

  test('another restaurant\'s calls are invisible and cannot be handled (404)', async () => {
    const a = await setup();
    const b = await setup('beta');
    const theirs = (await b.call(await b.session(b.table))).body.call;
    expect((await api(a.tok.owner, 'get', '/calls')).body.items).toEqual([]);
    expect((await api(a.tok.owner, 'patch', `/calls/${theirs.id}/handle`)).status).toBe(404);
    expect((await api(a.tok.owner, 'patch', '/calls/nope/handle')).status).toBe(404);
    expect((await runUnscoped(() => Call.findById(theirs.id))).status).toBe('open');
  });

  test('the TTL index expires calls after 30 days', async () => {
    await setup();
    const idx = (await Call.collection.indexes()).find((i) => i.expireAfterSeconds !== undefined);
    expect(idx).toMatchObject({ key: { createdAt: 1 }, expireAfterSeconds: 30 * 24 * 60 * 60 });
  });
});
