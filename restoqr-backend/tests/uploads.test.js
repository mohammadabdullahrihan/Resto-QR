import crypto from 'node:crypto';
import { jest } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { signUpload, destroyAsset, cloudinary, uploadFolder } from '../src/config/cloudinary.js';
import { startDb, stopDb, clearDb, makeWorld, bearer } from './helpers.js';

const app = createApp();
beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

const SECRET = process.env.CLOUDINARY_API_SECRET;
const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex');
const sign = (t, body) => request(app).post('/api/v1/uploads/sign').set(bearer(t)).send(body);

describe('POST /uploads/sign', () => {
  test('manager gets a menu signature whose folder comes from their own tenant', async () => {
    const w = await makeWorld(request, app);
    const res = await sign(w.manager.token, { kind: 'menu' });
    expect(res.status).toBe(200);
    const folder = `restoqr/${w.restaurant._id}/menu`;
    expect(res.body).toMatchObject({ folder, apiKey: '123456789012345', cloudName: 'demo-cloud', uploadPreset: 'restoqr_signed' });
    // Cloudinary's algorithm: sha1("folder=…&timestamp=…&upload_preset=…" + api_secret), params sorted by name.
    expect(res.body.signature).toBe(sha1(`folder=${folder}&timestamp=${res.body.timestamp}&upload_preset=restoqr_signed${SECRET}`));
    expect(Math.abs(res.body.timestamp - Date.now() / 1000)).toBeLessThan(5);
  });

  test('the signature depends on the tenant folder: two restaurants never share one', async () => {
    const a = await makeWorld(request, app);
    const b = await makeWorld(request, app, 'beta');
    const [ra, rb] = [await sign(a.owner.token, { kind: 'menu' }), await sign(b.owner.token, { kind: 'menu' })];
    expect(ra.body.folder).not.toBe(rb.body.folder);
    expect(ra.body.signature).not.toBe(rb.body.signature);
    expect(rb.body.folder).toBe(`restoqr/${b.restaurant._id}/menu`);
  });

  test('a client-supplied folder / publicId / params are rejected, never used', async () => {
    const w = await makeWorld(request, app);
    for (const extra of [{ folder: 'restoqr/someone-else/menu' }, { public_id: 'x' }, { timestamp: 1 }, { restaurantId: '64b7f0c2a1b2c3d4e5f60718' }]) {
      expect((await sign(w.owner.token, { kind: 'menu', ...extra })).status).toBe(400);
    }
    expect((await sign(w.owner.token, {})).status).toBe(400);
    expect((await sign(w.owner.token, { kind: '../../etc' })).status).toBe(400);
  });

  test('only the owner may sign a logo upload; manager may sign menu images', async () => {
    const w = await makeWorld(request, app);
    expect((await sign(w.owner.token, { kind: 'logo' })).body.folder).toBe(`restoqr/${w.restaurant._id}/logo`);
    expect((await sign(w.manager.token, { kind: 'logo' })).status).toBe(403);
    expect((await sign(w.manager.token, { kind: 'menu' })).status).toBe(200);
  });

  test('a logo signature is bound to the logo folder, which is exactly where PATCH /restaurant expects the logo', async () => {
    const w = await makeWorld(request, app);
    const res = await sign(w.owner.token, { kind: 'logo' });
    expect(res.status).toBe(200);
    expect(res.body.folder).toBe(`restoqr/${w.restaurant._id}/logo`);
    expect(res.body.signature).toBe(sha1(`folder=${res.body.folder}&timestamp=${res.body.timestamp}&upload_preset=restoqr_signed${SECRET}`));
    // Cloudinary stores the file as `<folder>/<random>`; the settings API accepts that and nothing outside it.
    const publicId = `${res.body.folder}/abc123`;
    const url = 'https://res.cloudinary.com/demo-cloud/image/upload/v1/' + publicId + '.png';
    const saved = await request(app).patch('/api/v1/restaurant').set(bearer(w.owner.token)).send({ logo: { publicId, url, width: 512, height: 512 } });
    expect(saved.status).toBe(200);
    expect(saved.body.restaurant.logo.publicId).toBe(publicId);
  });

  test('cashier, waiter, kitchen → 403; anonymous → 401', async () => {
    const w = await makeWorld(request, app);
    for (const who of [w.cashier, w.waiter, w.kitchen]) expect((await sign(who.token, { kind: 'menu' })).status).toBe(403);
    expect((await request(app).post('/api/v1/uploads/sign').send({ kind: 'menu' })).status).toBe(401);
  });

  test('never exposes the API secret', async () => {
    const w = await makeWorld(request, app);
    const res = await sign(w.owner.token, { kind: 'menu' });
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
    expect(Object.keys(res.body).sort()).toEqual(['apiKey', 'cloudName', 'folder', 'signature', 'timestamp', 'uploadPreset']);
  });
});

describe('cloudinary helpers', () => {
  test('signUpload is deterministic for a fixed clock and folder', () => {
    const a = signUpload(uploadFolder('abc', 'menu'), 1_700_000_000_000);
    expect(a.timestamp).toBe(1_700_000_000);
    expect(a.signature).toBe(sha1(`folder=restoqr/abc/menu&timestamp=1700000000&upload_preset=restoqr_signed${SECRET}`));
  });

  test('destroyAsset returns true on ok, false otherwise, and never throws', async () => {
    const spy = jest.spyOn(cloudinary.uploader, 'destroy');
    spy.mockResolvedValueOnce({ result: 'ok' });
    expect(await destroyAsset('restoqr/abc/menu/x')).toBe(true);
    spy.mockResolvedValueOnce({ result: 'not found' });
    expect(await destroyAsset('restoqr/abc/menu/y')).toBe(false);
    spy.mockRejectedValueOnce(new Error('network down'));
    expect(await destroyAsset('restoqr/abc/menu/z')).toBe(false);
    expect(await destroyAsset(undefined)).toBe(false);
    expect(spy).toHaveBeenCalledTimes(3);
    spy.mockRestore();
  });
});
