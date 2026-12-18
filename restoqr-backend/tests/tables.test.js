import express from 'express';
import request from 'supertest';
import mongoose from '../src/config/mongoose.js';
import { createApp } from '../src/app.js';
import { authenticateTable } from '../src/middleware/tableAuth.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { signTableToken } from '../src/modules/auth/tokens.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { Table } from '../src/models/Table.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

const app = createApp();
const tableApp = express();
tableApp.get('/table', authenticateTable, (req, res) => res.json({ ok: true }));
tableApp.use(errorHandler);

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

const url = '/api/v1/tables';
const audits = (action) => runUnscoped(() => AuditLog.find({ action }).sort({ createdAt: 1 }));
const create = (t, body) => request(app).post(url).set(bearer(t)).send(body);

describe('create & list', () => {
  test('manager creates tables with an unguessable QR token; every staff role lists; only managers see the token', async () => {
    const w = await makeWorld(request, app);
    const res = await create(w.manager.token, { label: '৫', section: 'ছাদ', capacity: 6 });
    expect(res.status).toBe(201);
    expect(res.body.table).toMatchObject({ label: '৫', section: 'ছাদ', capacity: 6, isActive: true, qrRotatedAt: null });
    expect(res.body.table.qrToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    await create(w.owner.token, { label: 'A3' });

    for (const who of [w.owner, w.manager]) {
      const list = (await request(app).get(url).set(bearer(who.token))).body.items;
      expect(list).toHaveLength(2);
      expect(list.every((t) => t.qrToken)).toBe(true);
    }
    for (const who of [w.cashier, w.waiter, w.kitchen]) {
      const list = (await request(app).get(url).set(bearer(who.token))).body.items;
      expect(list).toHaveLength(2);
      expect(JSON.stringify(list)).not.toMatch(/qrToken|qrRotatedAt/);
    }
    expect((await request(app).get(url)).status).toBe(401);
    expect(await audits('table.create')).toHaveLength(2);
  });

  test('labels sort naturally (2 before 10) and the active filter works', async () => {
    const w = await makeWorld(request, app);
    for (const label of ['10', '2', '1']) await create(w.owner.token, { label });
    const t = (await request(app).get(url).set(bearer(w.owner.token))).body.items;
    expect(t.map((x) => x.label)).toEqual(['1', '2', '10']);
    await request(app).patch(`${url}/${t[0].id}`).set(bearer(w.owner.token)).send({ isActive: false });
    expect((await request(app).get(`${url}?active=true`).set(bearer(w.owner.token))).body.items).toHaveLength(2);
    expect((await request(app).get(`${url}?active=false`).set(bearer(w.owner.token))).body.items).toHaveLength(1);
  });

  test('duplicate label → 409 (also on rename), but the same label works in another restaurant', async () => {
    const w = await makeWorld(request, app);
    const b = await makeWorld(request, app, 'beta');
    await create(w.owner.token, { label: '5' });
    const dup = await create(w.owner.token, { label: '5' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE');
    const other = (await create(w.owner.token, { label: '6' })).body.table;
    expect((await request(app).patch(`${url}/${other.id}`).set(bearer(w.owner.token)).send({ label: '5' })).status).toBe(409);
    expect((await create(b.owner.token, { label: '5' })).status).toBe(201);
  });

  test.each([
    ['empty label', { label: ' ' }],
    ['21-char label', { label: 'x'.repeat(21) }],
    ['capacity 0', { label: 'x', capacity: 0 }],
    ['capacity 51', { label: 'x', capacity: 51 }],
    ['float capacity', { label: 'x', capacity: 2.5 }],
    ['client-supplied qrToken', { label: 'x', qrToken: 'AAAAAAAAAAAAAAAAAAAAAA' }],
    ['client-supplied restaurantId', { label: 'x', restaurantId: '64b7f0c2a1b2c3d4e5f60718' }],
  ])('validation: %s → 400', async (_n, body) => {
    const w = await makeWorld(request, app);
    expect((await create(w.owner.token, body)).status).toBe(400);
  });

  test('cashier / waiter / kitchen cannot write (403)', async () => {
    const w = await makeWorld(request, app);
    const t = (await create(w.owner.token, { label: '1' })).body.table;
    for (const who of [w.cashier, w.waiter, w.kitchen]) {
      expect((await create(who.token, { label: 'x' })).status).toBe(403);
      expect((await request(app).patch(`${url}/${t.id}`).set(bearer(who.token)).send({ label: 'y' })).status).toBe(403);
      expect((await request(app).post(`${url}/${t.id}/rotate-qr`).set(bearer(who.token))).status).toBe(403);
      expect((await request(app).delete(`${url}/${t.id}`).set(bearer(who.token))).status).toBe(403);
    }
  });
});

describe('update', () => {
  test('edits label/section/capacity/active with before/after audit; rejects an empty body', async () => {
    const w = await makeWorld(request, app);
    const t = (await create(w.owner.token, { label: '1', capacity: 4 })).body.table;
    const res = await request(app).patch(`${url}/${t.id}`).set(bearer(w.manager.token)).send({ label: '1A', capacity: 8, isActive: false });
    expect(res.body.table).toMatchObject({ label: '1A', capacity: 8, isActive: false });
    const [row] = await audits('table.update');
    expect(row.before).toMatchObject({ label: '1', capacity: 4, isActive: true });
    expect(row.after).toMatchObject({ label: '1A', capacity: 8, isActive: false });
    expect((await request(app).patch(`${url}/${t.id}`).set(bearer(w.owner.token)).send({})).status).toBe(400);
    expect((await request(app).patch(`${url}/${t.id}`).set(bearer(w.owner.token)).send({ qrToken: 'x' })).status).toBe(400);
  });
});

describe('rotate QR', () => {
  test('issues a new token, kills the old one at once, and invalidates sessions started from it', async () => {
    const w = await makeWorld(request, app);
    const t = (await create(w.owner.token, { label: '5' })).body.table;
    const oldSession = signTableToken({ restaurantId: w.restaurant._id, tableId: t.id, rot: 0 });
    expect((await request(tableApp).get('/table').set(bearer(oldSession))).status).toBe(200);

    const res = await request(app).post(`${url}/${t.id}/rotate-qr`).set(bearer(w.manager.token));
    expect(res.status).toBe(200);
    expect(res.body.table.qrToken).not.toBe(t.qrToken);
    expect(res.body.table.qrToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(res.body.table.qrRotatedAt).toBeTruthy();

    // the printed QR no longer resolves; sessions from before the rotation are refused
    expect(await runUnscoped(() => Table.findOne({ qrToken: t.qrToken }))).toBeNull();
    const rejected = await request(tableApp).get('/table').set(bearer(oldSession));
    expect(rejected.status).toBe(401);
    expect(rejected.body.error.code).toBe('TABLE_TOKEN_INVALID');
    const rot = new Date(res.body.table.qrRotatedAt).getTime();
    expect((await request(tableApp).get('/table').set(bearer(signTableToken({ restaurantId: w.restaurant._id, tableId: t.id, rot })))).status).toBe(200);

    const [row] = await audits('table.qr_rotate');
    expect(String(row.entityId)).toBe(t.id);
    expect(JSON.stringify(row.toObject())).not.toContain(res.body.table.qrToken); // the token is not written to the log
  });

  test('every rotation yields a fresh token', async () => {
    const w = await makeWorld(request, app);
    const t = (await create(w.owner.token, { label: '5' })).body.table;
    const seen = new Set([t.qrToken]);
    for (let i = 0; i < 5; i++) seen.add((await request(app).post(`${url}/${t.id}/rotate-qr`).set(bearer(w.owner.token))).body.table.qrToken);
    expect(seen.size).toBe(6);
  });
});

describe('delete', () => {
  test('removes a table that has no history', async () => {
    const w = await makeWorld(request, app);
    const t = (await create(w.owner.token, { label: '5' })).body.table;
    expect((await request(app).delete(`${url}/${t.id}`).set(bearer(w.owner.token))).status).toBe(204);
    expect((await request(app).get(`${url}/${t.id}`).set(bearer(w.owner.token))).status).toBe(404);
    expect((await audits('table.update'))[0].after).toMatchObject({ deleted: true });
  });

  test('a table that has had sessions is deactivated instead (history stays intact)', async () => {
    const w = await makeWorld(request, app);
    const t = (await create(w.owner.token, { label: '5' })).body.table;
    // Stand-in for the TableSession model (P2-06).
    const S = mongoose.models.TableSession ?? mongoose.model('TableSession', new mongoose.Schema({ tableId: mongoose.Schema.Types.ObjectId }));
    await S.collection.insertOne({ tableId: new mongoose.Types.ObjectId(t.id) });
    const res = await request(app).delete(`${url}/${t.id}`).set(bearer(w.owner.token));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deactivated: true });
    expect((await request(app).get(`${url}/${t.id}`).set(bearer(w.owner.token))).body.table.isActive).toBe(false);
    await S.collection.deleteMany({});
  });
});

describe('tenant isolation', () => {
  test('another restaurant\'s table is 404 for read, update, rotate and delete; never listed', async () => {
    const a = await makeWorld(request, app);
    const b = await makeWorld(request, app, 'beta');
    const theirs = (await create(b.owner.token, { label: 'X' })).body.table;
    const t = a.owner.token;
    expect((await request(app).get(url).set(bearer(t))).body.items).toEqual([]);
    expect((await request(app).get(`${url}/${theirs.id}`).set(bearer(t))).status).toBe(404);
    expect((await request(app).patch(`${url}/${theirs.id}`).set(bearer(t)).send({ label: 'hijack' })).status).toBe(404);
    expect((await request(app).post(`${url}/${theirs.id}/rotate-qr`).set(bearer(t))).status).toBe(404);
    expect((await request(app).delete(`${url}/${theirs.id}`).set(bearer(t))).status).toBe(404);
    expect((await request(app).get(`${url}/nope`).set(bearer(t))).status).toBe(404);
    const row = await runUnscoped(() => Table.findById(theirs.id));
    expect(row.label).toBe('X');
    expect(row.qrToken).toBe(theirs.qrToken);
  });
});
