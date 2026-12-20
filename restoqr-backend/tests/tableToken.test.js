import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { startDb, stopDb, clearDb, makeRestaurant } from './helpers.js';
import { Table } from '../src/models/Table.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { env } from '../src/config/env.js';
import { signAccessToken, signTableToken, verifyAccessToken, verifyTableToken, issueRefreshToken, verifyRefreshToken } from '../src/modules/auth/tokens.js';
import { authenticate } from '../src/middleware/auth.js';
import { authenticateTable } from '../src/middleware/tableAuth.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { runUnscoped, getTenantId } from '../src/utils/tenantContext.js';

const app = express();
app.get('/table', authenticateTable, (req, res) => res.json({ table: req.table, tenant: getTenantId() }));
app.get('/staff', authenticate, (req, res) => res.json({ user: req.user }));
app.use(errorHandler);

const bearer = (t) => ({ Authorization: `Bearer ${t}` });

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

async function setup() {
  const a = await makeRestaurant('alpha');
  const table = await runUnscoped(() => Table.create({ restaurantId: a.restaurant._id, label: '5' }));
  const token = signTableToken({ restaurantId: a.restaurant._id, tableId: table._id });
  return { a, table, token };
}

describe('token separation (P1-15)', () => {
  test('a table token is rejected as an access token, and vice versa', async () => {
    const { a, table, token } = await setup();
    expect(() => verifyAccessToken(token)).toThrow();
    expect(() => verifyTableToken(signAccessToken(a.owner))).toThrow();
    expect((await request(app).get('/staff').set(bearer(token))).status).toBe(401);
    expect((await request(app).get('/table').set(bearer(signAccessToken(a.owner)))).status).toBe(401);
    expect(verifyTableToken(token)).toMatchObject({ typ: 'table', tableId: String(table._id) });
  });

  test('a refresh token is not accepted as either', async () => {
    const { a } = await setup();
    const { token: refresh } = await issueRefreshToken(a.owner);
    expect(() => verifyAccessToken(refresh)).toThrow();
    expect(() => verifyTableToken(refresh)).toThrow();
    expect(() => verifyRefreshToken(signTableToken({ restaurantId: a.restaurant._id, tableId: a.owner._id }))).toThrow();
  });

  test('a table token signed with the wrong secret, or typ forged on an access token, is rejected', async () => {
    const { a, table } = await setup();
    const wrongSecret = jwt.sign({ typ: 'table', restaurantId: String(a.restaurant._id), tableId: String(table._id), rot: 0 }, env.JWT_ACCESS_SECRET);
    expect(() => verifyTableToken(wrongSecret)).toThrow();
    const noTyp = jwt.sign({ restaurantId: String(a.restaurant._id), tableId: String(table._id), rot: 0 }, env.JWT_TABLE_SECRET);
    const noRot = jwt.sign({ typ: 'table', restaurantId: String(a.restaurant._id), tableId: String(table._id) }, env.JWT_TABLE_SECRET);
    expect(() => verifyTableToken(noRot)).toThrow();
    expect(() => verifyTableToken(noTyp)).toThrow();
    const forgedAccess = jwt.sign({ typ: 'table', role: 'owner' }, env.JWT_ACCESS_SECRET, { subject: 'x' });
    expect(() => verifyAccessToken(forgedAccess)).toThrow();
  });
});

describe('authenticateTable (P1-16)', () => {
  test('valid token: sets req.table and the tenant context', async () => {
    const { a, table, token } = await setup();
    const res = await request(app).get('/table').set(bearer(token));
    expect(res.status).toBe(200);
    expect(res.body.table).toEqual({ id: String(table._id), label: '5', restaurantId: String(a.restaurant._id), stale: false, ge: 0, epoch: 0 });
    expect(res.body.tenant).toBe(String(a.restaurant._id));
  });

  test.each([
    ['no header', {}],
    ['not bearer', { Authorization: 'Basic abc' }],
    ['garbage', { Authorization: 'Bearer nope' }],
  ])('rejects %s with TABLE_TOKEN_INVALID', async (_n, headers) => {
    const res = await request(app).get('/table').set(headers);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TABLE_TOKEN_INVALID');
  });

  test('expired token', async () => {
    const { a, table } = await setup();
    const expired = jwt.sign({ typ: 'table', restaurantId: String(a.restaurant._id), tableId: String(table._id), rot: 0 }, env.JWT_TABLE_SECRET, { expiresIn: -10 });
    expect((await request(app).get('/table').set(bearer(expired))).status).toBe(401);
  });

  test('deactivated table is rejected immediately', async () => {
    const { table, token } = await setup();
    await runUnscoped(() => Table.updateOne({ _id: table._id }, { isActive: false }));
    const res = await request(app).get('/table').set(bearer(token));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TABLE_TOKEN_INVALID');
  });

  test('deleted table', async () => {
    const { table, token } = await setup();
    await runUnscoped(() => Table.deleteOne({ _id: table._id }));
    expect((await request(app).get('/table').set(bearer(token))).status).toBe(401);
  });

  test('suspended restaurant is refused (403 ACCOUNT_SUSPENDED)', async () => {
    const { a, token } = await setup();
    await runUnscoped(() => Restaurant.updateOne({ _id: a.restaurant._id }, { subscriptionStatus: 'suspended' }));
    const res = await request(app).get('/table').set(bearer(token));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  test('regenerating the QR kills sessions issued before the rotation', async () => {
    const { table, token } = await setup();
    expect((await request(app).get('/table').set(bearer(token))).status).toBe(200);
    const rotatedAt = new Date();
    await runUnscoped(() => Table.updateOne({ _id: table._id }, { qrRotatedAt: rotatedAt }));
    expect((await request(app).get('/table').set(bearer(token))).status).toBe(401);
    // a session issued right after the rotation (even within the same second) is valid
    const fresh = signTableToken({ restaurantId: table.restaurantId, tableId: table._id, rot: rotatedAt.getTime() });
    expect((await request(app).get('/table').set(bearer(fresh))).status).toBe(200);
  });

  test('a token from before the table’s last session close still authenticates but is marked stale; a fresh one is not', async () => {
    const { table, token } = await setup();
    await runUnscoped(() => Table.updateOne({ _id: table._id }, { $set: { guestEpoch: 1_700_000_000_000 } }));
    const res = await request(app).get('/table').set(bearer(token));
    expect(res.status).toBe(200);
    expect(res.body.table.stale).toBe(true);
    const fresh = signTableToken({ restaurantId: table.restaurantId, tableId: table._id, ge: 1_700_000_000_000 });
    expect((await request(app).get('/table').set(bearer(fresh))).body.table.stale).toBe(false);
  });

  test('a token whose restaurantId claim does not match the table is rejected', async () => {
    const { table } = await setup();
    const b = await makeRestaurant('beta');
    const forged = signTableToken({ restaurantId: b.restaurant._id, tableId: table._id });
    expect((await request(app).get('/table').set(bearer(forged))).status).toBe(401);
  });
});

describe('Table model', () => {
  test('qrToken is 22 url-safe chars, unique, and label is unique per restaurant', async () => {
    const a = await makeRestaurant('alpha');
    const b = await makeRestaurant('beta');
    const t1 = await runUnscoped(() => Table.create({ restaurantId: a.restaurant._id, label: '1' }));
    const t2 = await runUnscoped(() => Table.create({ restaurantId: b.restaurant._id, label: '1' })); // same label, other tenant: ok
    expect(t1.qrToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(t1.qrToken).not.toBe(t2.qrToken);
    await expect(runUnscoped(() => Table.create({ restaurantId: a.restaurant._id, label: '1' }))).rejects.toThrow(/duplicate key/);
    await expect(runUnscoped(() => Table.create({ restaurantId: a.restaurant._id, label: '2', capacity: 0 }))).rejects.toThrow();
  });

  test('is tenant-scoped like every other model', async () => {
    const { a } = await setup();
    const b = await makeRestaurant('beta');
    const { runWithTenant } = await import('../src/utils/tenantContext.js');
    expect(await runWithTenant(b.restaurant._id, () => Table.find())).toHaveLength(0);
    expect(await runWithTenant(a.restaurant._id, () => Table.find())).toHaveLength(1);
  });
});
