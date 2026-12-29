import http from 'node:http';
import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { initSockets, getIo } from '../src/sockets/index.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';
import { Order } from '../src/models/Order.js';
import { etaOf } from '../src/modules/orders/orderPricing.js';

// "Ready in about N minutes" on the guest's order: the longest preparation time among the dishes, worked out by the server when the
// order is placed (never taken from the caller).
const app = createApp();
beforeAll(async () => {
  await startDb();
  await Order.init();
  initSockets(http.createServer());
});
afterAll(async () => {
  getIo()?.close();
  await stopDb();
});
beforeEach(clearDb);

const staff = (t, method, path, body) => request(app)[method](`/api/v1${path}`).set(bearer(t)).send(body);

async function setup() {
  const w = await makeWorld(request, app, 'alpha');
  const cat = (await staff(w.owner.token, 'post', '/menu/categories', { nameBn: 'ভাত' })).body.category;
  const make = async (nameBn, extra) => (await staff(w.owner.token, 'post', '/menu/items', { categoryId: cat.id, nameBn, price: 10000, ...extra })).body.item;
  const quick = await make('লাচ্ছি', { prepTimeMin: 5 });
  const slow = await make('কাচ্চি', { prepTimeMin: 25 });
  const none = await make('পানি');
  const table = (await staff(w.owner.token, 'post', '/tables', { label: '৫' })).body.table;
  const token = (await request(app).get(`/api/v1/public/r/alpha/t/${table.qrToken}`)).body.sessionToken;
  const place = (items, extra = {}) => request(app).post('/api/v1/public/orders').set(bearer(token)).send({ clientOrderId: crypto.randomUUID(), items, ...extra });
  return { quick, slow, none, place };
}

describe('etaOf', () => {
  test('is the longest prep time, ignoring dishes without one', () => {
    expect(etaOf([{ prepTimeMin: 5 }, { prepTimeMin: 25 }, { prepTimeMin: null }])).toBe(25);
    expect(etaOf([{ prepTimeMin: null }, { prepTimeMin: 0 }])).toBeNull();
    expect(etaOf([])).toBeNull();
  });
});

describe('the guest order carries etaMin', () => {
  test('the longest prep time of the dishes ordered', async () => {
    const s = await setup();
    const res = await s.place([{ menuItemId: s.quick.id, qty: 1 }, { menuItemId: s.slow.id, qty: 1 }]);
    expect(res.status).toBe(201);
    expect(res.body.order.etaMin).toBe(25);
  });

  test('null when no dish has a prep time', async () => {
    const s = await setup();
    const res = await s.place([{ menuItemId: s.none.id, qty: 2 }]);
    expect(res.body.order.etaMin).toBeNull();
  });

  test('a value sent by the caller is never used', async () => {
    const s = await setup();
    const res = await s.place([{ menuItemId: s.quick.id, qty: 1 }], { etaMin: 1 });
    if (res.status === 201) expect(res.body.order.etaMin).toBe(5);
    else expect(res.status).toBe(400);
  });
});
