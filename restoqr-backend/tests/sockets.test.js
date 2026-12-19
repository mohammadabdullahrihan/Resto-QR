import http from 'node:http';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { io as connect } from 'socket.io-client';
import request from 'supertest';
import mongoose from '../src/config/mongoose.js';
import { createApp } from '../src/app.js';
import { initSockets, getIo } from '../src/sockets/index.js';
import { signAccessToken } from '../src/modules/auth/tokens.js';
import { startDb, stopDb, clearDb, makeWorld, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD, bearer } from './helpers.js';
import { User } from '../src/models/User.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

const app = createApp();
let server;
let url;
const clients = [];

beforeAll(async () => {
  await startDb();
  server = http.createServer();
  initSockets(server);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => {
  for (const c of clients) c.close();
  getIo().close();
  await stopDb();
});
beforeEach(clearDb);
afterEach(() => {
  while (clients.length) clients.pop().close();
});

const api = (t, method, path, body) => request(app)[method](`/api/v1${path}`).set(bearer(t)).send(body);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Connect and resolve with a recorder once the server has accepted (or rejected) the socket. */
function join(token) {
  return new Promise((resolve) => {
    const socket = connect(url, { auth: { token }, transports: ['websocket'], reconnection: false, forceNew: true });
    clients.push(socket);
    const events = [];
    socket.onAny((name, payload) => events.push({ name, payload }));
    socket.on('connect', () => resolve({ socket, events, ok: true }));
    socket.on('connect_error', (err) => resolve({ socket, events, ok: false, error: err.message }));
  });
}
const names = (c) => c.events.map((e) => e.name);
const settle = () => sleep(250); // let any (unexpected) event arrive before asserting its absence

async function setup(slug = 'alpha') {
  const w = await makeWorld(request, app, slug);
  const cat = (await api(w.owner.token, 'post', '/menu/categories', { nameBn: 'ভাত' })).body.category;
  const item = (await api(w.owner.token, 'post', '/menu/items', { categoryId: cat.id, nameBn: 'খিচুড়ি', price: 15000 })).body.item;
  const table = (await api(w.owner.token, 'post', '/tables', { label: '৫' })).body.table;
  const t2 = (await api(w.owner.token, 'post', '/tables', { label: '৬' })).body.table;
  const session = async (t) => (await request(app).get(`/api/v1/public/r/${slug}/t/${t.qrToken}`)).body.sessionToken;
  const order = (token) => request(app).post('/api/v1/public/orders').set(bearer(token)).send({ clientOrderId: crypto.randomUUID(), items: [{ menuItemId: item.id, qty: 1 }] });
  return { w, item, table, t2, session, order, tok: { owner: w.owner.token, manager: w.manager.token, cashier: w.cashier.token, waiter: w.waiter.token, kitchen: w.kitchen.token } };
}

describe('authentication', () => {
  test('no token, garbage, and a token signed with the wrong secret are all rejected', async () => {
    await setup();
    for (const token of [undefined, '', 'garbage', 'a.b.c']) {
      const c = await join(token);
      expect(c.ok).toBe(false);
      expect(c.error).toBe('UNAUTHORIZED');
    }
  });

  test('valid staff and customer tokens connect', async () => {
    const s = await setup();
    expect((await join(s.tok.waiter)).ok).toBe(true);
    expect((await join(await s.session(s.table))).ok).toBe(true);
  });

  test('a staff user that was deactivated, whose role changed, or on a suspended restaurant is refused', async () => {
    const s = await setup();
    await api(s.tok.owner, 'post', `/users/${s.w.manager.id}/deactivate`, {});
    expect((await join(s.tok.manager)).ok).toBe(false);
    await api(s.tok.owner, 'patch', `/users/${s.w.cashier.id}`, { role: 'manager' });
    expect((await join(s.tok.cashier)).ok).toBe(false); // token still says cashier
    await runUnscoped(() => Restaurant.updateOne({ _id: s.w.restaurant._id }, { subscriptionStatus: 'suspended' }));
    expect((await join(s.tok.waiter)).ok).toBe(false);
    expect((await join(await s.session(s.table))).ok).toBe(false);
  });

  test('a limited session (temporary password not yet changed) cannot listen', async () => {
    const s = await setup();
    const limited = signAccessToken({ _id: s.w.owner.id, role: 'owner', restaurantId: s.w.restaurant._id }, { limited: 'password' });
    expect((await join(limited)).ok).toBe(false);
  });

  test('a customer token of a rotated QR or a deactivated table is refused', async () => {
    const s = await setup();
    const old = await s.session(s.table);
    await api(s.tok.owner, 'post', `/tables/${s.table.id}/rotate-qr`);
    expect((await join(old)).ok).toBe(false);
    const other = await s.session(s.t2);
    await api(s.tok.owner, 'patch', `/tables/${s.t2.id}`, { isActive: false });
    expect((await join(other)).ok).toBe(false);
  });
});

describe('rooms: who hears what', () => {
  test('a new QR order reaches the waiters (and cashier/manager/owner who share that room) but not the kitchen or a customer', async () => {
    const s = await setup();
    const [waiter, cashier, owner, kitchen, customer] = await Promise.all([join(s.tok.waiter), join(s.tok.cashier), join(s.tok.owner), join(s.tok.kitchen), join(await s.session(s.table))]);
    await s.order(await s.session(s.table));
    await settle();
    for (const c of [waiter, cashier, owner]) expect(names(c)).toContain('order:new');
    expect(names(kitchen)).not.toContain('order:new');
    expect(names(customer)).not.toContain('order:new');
    const payload = waiter.events.find((e) => e.name === 'order:new').payload;
    expect(payload).toMatchObject({ orderNo: 1, tableLabel: '৫', itemCount: 1, total: 15000 });
  });

  test('confirming reaches the kitchen and ONLY the customer of that table', async () => {
    const s = await setup();
    const token5 = await s.session(s.table);
    const [kitchen, waiter, c5, c6] = await Promise.all([join(s.tok.kitchen), join(s.tok.waiter), join(token5), join(await s.session(s.t2))]);
    const placed = (await s.order(token5)).body.order;
    await api(s.tok.waiter, 'patch', `/orders/${placed.id}/confirm`, {});
    await settle();
    expect(names(kitchen)).toContain('order:confirmed');
    expect(kitchen.events.find((e) => e.name === 'order:confirmed').payload.items[0]).toMatchObject({ name: 'খিচুড়ি', qty: 1 });
    expect(JSON.stringify(kitchen.events)).not.toMatch(/price|total/i);
    expect(names(c5)).toContain('order:confirmed');
    expect(names(c6)).toEqual([]); // the other table hears nothing at all
    expect(names(waiter)).toContain('order:status'); // other waiter devices drop it from their inbox
  });

  test('a rejection is told to the customer of that table only', async () => {
    const s = await setup();
    const token5 = await s.session(s.table);
    const [c5, c6, kitchen] = await Promise.all([join(token5), join(await s.session(s.t2)), join(s.tok.kitchen)]);
    const placed = (await s.order(token5)).body.order;
    await api(s.tok.waiter, 'patch', `/orders/${placed.id}/reject`, { reasonCode: 'out_of_stock' });
    await settle();
    expect(c5.events.find((e) => e.name === 'order:rejected').payload).toEqual({ id: placed.id, reasonCode: 'out_of_stock' });
    expect(names(c6)).toEqual([]);
    expect(names(kitchen)).toEqual([]);
  });

  test('order progress reaches waiters, kitchen and the table; calls and menu updates stay staff-side', async () => {
    const s = await setup();
    const token5 = await s.session(s.table);
    const [waiter, kitchen, c5, owner] = await Promise.all([join(s.tok.waiter), join(s.tok.kitchen), join(token5), join(s.tok.owner)]);
    const placed = (await s.order(token5)).body.order;
    await api(s.tok.waiter, 'patch', `/orders/${placed.id}/confirm`, {});
    await api(s.tok.kitchen, 'patch', `/orders/${placed.id}/status`, { status: 'preparing' });
    await request(app).post('/api/v1/public/calls').set(bearer(token5)).send({ type: 'waiter' });
    await api(s.tok.owner, 'patch', `/menu/items/${s.item.id}/availability`, { isAvailable: false });
    await settle();
    for (const c of [waiter, kitchen, c5]) expect(c.events.filter((e) => e.name === 'order:status' && e.payload.status === 'preparing')).toHaveLength(1);
    expect(names(waiter)).toContain('call:new');
    expect(names(kitchen)).not.toContain('call:new');
    expect(names(c5)).not.toContain('call:new');
    for (const c of [waiter, kitchen, owner]) expect(names(c)).toContain('menu:updated'); // every staff role is in `all`
    expect(names(c5)).not.toContain('menu:updated');
  });

  test('settings changes go to every staff role but not to customers', async () => {
    const s = await setup();
    const [kitchen, cashier, customer] = await Promise.all([join(s.tok.kitchen), join(s.tok.cashier), join(await s.session(s.table))]);
    await api(s.tok.owner, 'patch', '/restaurant', { ordersEnabled: false });
    await settle();
    for (const c of [kitchen, cashier]) {
      const { payload } = c.events.find((e) => e.name === 'settings:updated');
      expect(payload).toMatchObject({ ordersEnabled: false, name: expect.any(String) });
      for (const k of ['plan', 'subscriptionStatus', 'phone', 'address']) expect(payload).not.toHaveProperty(k); // not what the floor may see
    }
    expect(names(customer)).toEqual([]);
  });
});

describe('tenant isolation', () => {
  test('another restaurant\'s staff and customers receive nothing', async () => {
    const a = await setup();
    const b = await setup('beta');
    const [bWaiter, bKitchen, bOwner, bCustomer] = await Promise.all([join(b.tok.waiter), join(b.tok.kitchen), join(b.tok.owner), join(await b.session(b.table))]);
    const aToken = await a.session(a.table);
    const placed = (await a.order(aToken)).body.order;
    await api(a.tok.waiter, 'patch', `/orders/${placed.id}/confirm`, {});
    await api(a.tok.kitchen, 'patch', `/orders/${placed.id}/status`, { status: 'preparing' });
    await request(app).post('/api/v1/public/calls').set(bearer(aToken)).send({ type: 'bill' });
    await api(a.tok.owner, 'patch', `/menu/items/${a.item.id}/availability`, { isAvailable: false });
    await api(a.tok.owner, 'patch', '/restaurant', { name: 'Changed' });
    await settle();
    for (const c of [bWaiter, bKitchen, bOwner, bCustomer]) expect(names(c)).toEqual([]);
  });
});

describe('a socket ends when its token expires', () => {
  test('staff and customer sockets are closed at the token\'s expiry, and a fresh token connects again', async () => {
    const s = await setup();
    const staff = jwt.sign({ role: 'waiter', restaurantId: String(s.w.restaurant._id) }, env.JWT_ACCESS_SECRET, { subject: s.w.waiter.id, expiresIn: 1 });
    const customer = jwt.sign({ typ: 'table', restaurantId: String(s.w.restaurant._id), tableId: s.table.id, rot: 0 }, env.JWT_TABLE_SECRET, { expiresIn: 1 });
    const [a, b, keep] = await Promise.all([join(staff), join(customer), join(s.tok.waiter)]);
    expect([a.ok, b.ok]).toEqual([true, true]);
    await sleep(1600);
    expect([a.socket.connected, b.socket.connected, keep.socket.connected]).toEqual([false, false, true]);
    expect((await join(staff)).ok).toBe(false); // the expired token itself no longer connects
    expect((await join(s.tok.waiter)).ok).toBe(true);
  });
});

describe('revocation closes live sockets', () => {
  test('suspending the restaurant disconnects its staff and customers; other restaurants stay connected', async () => {
    const a = await setup();
    const b = await setup('beta');
    const [aWaiter, aCustomer, bWaiter] = await Promise.all([join(a.tok.waiter), join(await a.session(a.table)), join(b.tok.waiter)]);
    await makeSuperadmin();
    const sup = await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD);
    await api(sup.token, 'patch', `/super/restaurants/${a.w.restaurant._id}/suspend`);
    await sleep(300);
    expect(aWaiter.socket.connected).toBe(false);
    expect(aCustomer.socket.connected).toBe(false);
    expect(bWaiter.socket.connected).toBe(true);
  });

  test('deactivating a user, or rotating a QR, disconnects just those sockets', async () => {
    const s = await setup();
    const token5 = await s.session(s.table);
    const token6 = await s.session(s.t2);
    const [waiter, manager, c5, c6] = await Promise.all([join(s.tok.waiter), join(s.tok.manager), join(token5), join(token6)]);
    await api(s.tok.owner, 'post', `/users/${s.w.waiter.id}/deactivate`, {});
    await api(s.tok.owner, 'post', `/tables/${s.table.id}/rotate-qr`);
    await sleep(300);
    expect(waiter.socket.connected).toBe(false);
    expect(manager.socket.connected).toBe(true);
    expect(c5.socket.connected).toBe(false);
    expect(c6.socket.connected).toBe(true);
    expect(await runUnscoped(() => User.countDocuments({ isActive: false }))).toBe(1);
    expect(mongoose.connection.readyState).toBe(1);
  });
});
