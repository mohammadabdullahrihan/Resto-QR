import { jest } from '@jest/globals';
import mongoose from '../src/config/mongoose.js';
import { startDb, stopDb, clearDb, makeRestaurant } from './helpers.js';
import { JobRun, claimRun, finishRun } from '../src/models/JobRun.js';
import { MenuItem } from '../src/models/MenuItem.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { Order } from '../src/models/Order.js';
import { closeIdleSessions } from '../src/jobs/closeIdleSessions.js';
import { cleanOrphanImages } from '../src/jobs/cleanOrphanImages.js';
import { purgeHandledInquiries } from '../src/jobs/purgeHandledInquiries.js';
import { Inquiry } from '../src/models/Inquiry.js';
import { startJobs, JOBS } from '../src/jobs/index.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

beforeAll(async () => {
  await startDb();
  await JobRun.init();
});
afterAll(stopDb);
beforeEach(async () => {
  await clearDb();
  await JobRun.deleteMany({});
});
afterEach(() => jest.useRealTimers());

const oid = () => new mongoose.Types.ObjectId();
const hoursAgo = (h, from = new Date()) => new Date(from.getTime() - h * 3600_000);
const raw = (name) => mongoose.connection.collection(name);

describe('claimRun: one winner per interval', () => {
  test('the first caller wins, the rest lose until the interval has passed', async () => {
    const t0 = new Date('2026-12-19T10:00:00Z');
    expect(await claimRun('x', 60_000, t0)).toBe(true);
    expect(await claimRun('x', 60_000, new Date(t0.getTime() + 59_999))).toBe(false);
    expect(await claimRun('x', 60_000, new Date(t0.getTime() + 60_000))).toBe(true);
    expect(await JobRun.countDocuments({ name: 'x' })).toBe(1);
  });

  test('simultaneous claims (several server instances) produce exactly one winner', async () => {
    const t0 = new Date();
    const results = await Promise.all(Array.from({ length: 12 }, () => claimRun('race', 60_000, t0)));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  test('jobs are independent, and a finished run is recorded', async () => {
    expect(await claimRun('a', 1000)).toBe(true);
    expect(await claimRun('b', 1000)).toBe(true);
    await finishRun('a', { closed: 3 });
    expect((await JobRun.findOne({ name: 'a' })).lastResult).toEqual({ closed: 3 });
  });
});

describe('closeIdleSessions', () => {
  const now = new Date('2026-12-19T12:00:00Z');
  const session = async (rid, { openedHoursAgo, orders = [], over = {} }) => {
    const tableId = oid();
    const ids = orders.map(() => oid());
    const doc = { restaurantId: rid, tableId, status: 'open', isOpen: true, openedAt: hoursAgo(openedHoursAgo, now), orderIds: ids, ...over };
    const { insertedId } = await raw('tablesessions').insertOne(doc);
    await Promise.all(orders.map((status, i) => raw('orders').insertOne({ _id: ids[i], restaurantId: rid, sessionId: insertedId, tableId, status, orderDate: '2026-12-19', orderNo: Math.floor(Math.random() * 1e9) })));
    return insertedId;
  };
  const state = async (id) => (await raw('tablesessions').findOne({ _id: id }));

  test('closes sessions older than 12 h that have nothing left to do, in every restaurant', async () => {
    const a = (await makeRestaurant('alpha')).restaurant._id;
    const b = (await makeRestaurant('beta')).restaurant._id;
    const empty = await session(a, { openedHoursAgo: 13 });
    const settled = await session(a, { openedHoursAgo: 20, orders: ['paid', 'cancelled', 'rejected'] });
    const other = await session(b, { openedHoursAgo: 30, orders: ['paid'] });
    const res = await closeIdleSessions({ now });
    expect(res).toEqual({ checked: 3, closed: 3 });
    for (const id of [empty, settled, other]) expect(await state(id)).toMatchObject({ status: 'closed', isOpen: false, closedAt: now });
  });

  test('leaves alone sessions that are recent, or still have an order to cook, serve or pay', async () => {
    const a = (await makeRestaurant('alpha')).restaurant._id;
    const recent = await session(a, { openedHoursAgo: 11.9 });
    const exactly = await session(a, { openedHoursAgo: 12 }); // the cut-off is strictly "older than 12 h"
    const busy = await Promise.all(['placed', 'confirmed', 'preparing', 'ready', 'served'].map((s) => session(a, { openedHoursAgo: 15, orders: ['paid', s] })));
    const res = await closeIdleSessions({ now });
    expect(res).toEqual({ checked: 5, closed: 0 }); // the 12 h session is not *older* than 12 h; the busy ones have work left
    expect((await state(recent)).isOpen).toBe(true);
    for (const id of busy) expect((await state(id)).isOpen).toBe(true);
    expect((await state(exactly)).isOpen).toBe(true);
  });

  test('a session that already closed, or got a new order while the job looked, is not touched', async () => {
    const a = (await makeRestaurant('alpha')).restaurant._id;
    await session(a, { openedHoursAgo: 40, orders: ['paid'], over: { status: 'closed', isOpen: false, closedAt: hoursAgo(30, now) } });
    const racing = await session(a, { openedHoursAgo: 40, orders: ['paid'] });
    // A new order attaches right after the job read the session: the closing write must not match.
    const realExists = Order.exists;
    jest.spyOn(Order, 'exists').mockImplementation(async (...args) => {
      const found = await realExists.apply(Order, args);
      await raw('tablesessions').updateOne({ _id: racing }, { $push: { orderIds: oid() } });
      return found;
    });
    const res = await closeIdleSessions({ now });
    jest.restoreAllMocks();
    expect(res).toEqual({ checked: 1, closed: 0 });
    expect((await state(racing)).isOpen).toBe(true);
  });

  test('works through at most `batch` sessions per run, oldest first', async () => {
    const a = (await makeRestaurant('alpha')).restaurant._id;
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push(await session(a, { openedHoursAgo: 20 + i }));
    expect(await closeIdleSessions({ now, batch: 2 })).toEqual({ checked: 2, closed: 2 });
    expect((await state(ids[4])).isOpen).toBe(false); // the oldest two
    expect((await state(ids[3])).isOpen).toBe(false);
    expect((await state(ids[0])).isOpen).toBe(true);
    expect(await closeIdleSessions({ now, batch: 10 })).toEqual({ checked: 3, closed: 3 });
  });
});

describe('cleanOrphanImages', () => {
  const now = new Date('2026-12-19T12:00:00Z');
  const asset = (id, ageHours) => ({ public_id: id, created_at: hoursAgo(ageHours, now).toISOString() });

  test('deletes old assets nothing points at, keeps referenced ones and fresh uploads', async () => {
    const a = (await makeRestaurant('alpha')).restaurant._id;
    await runUnscoped(async () => {
      await Restaurant.updateOne({ _id: a }, { logo: { publicId: 'restoqr/a/logo/keep-logo', url: 'https://res.cloudinary.com/x/logo.png' } });
      await MenuItem.collection.insertOne({ restaurantId: a, categoryId: oid(), nameBn: 'x', price: 100, image: { publicId: 'restoqr/a/menu/keep-menu', url: 'https://res.cloudinary.com/x/m.png' } });
    });
    const destroyed = [];
    const res = await cleanOrphanImages({
      now,
      configured: () => true,
      list: async (prefix) => {
        expect(prefix).toBe('restoqr/');
        return [asset('restoqr/a/logo/keep-logo', 100), asset('restoqr/a/menu/keep-menu', 100), asset('restoqr/a/menu/orphan-1', 48), asset('restoqr/a/menu/orphan-2', 24), asset('restoqr/a/menu/fresh', 1)];
      },
      destroy: async (id) => (destroyed.push(id), true),
    });
    expect(res).toEqual({ scanned: 4, deleted: 2 }); // the fresh upload is not even judged
    expect(destroyed.sort()).toEqual(['restoqr/a/menu/orphan-1', 'restoqr/a/menu/orphan-2']);
  });

  test('only counts deletes that succeeded, and does nothing when Cloudinary is not configured', async () => {
    const res = await cleanOrphanImages({ now, configured: () => true, list: async () => [asset('restoqr/x/1', 99), asset('restoqr/x/2', 99)], destroy: async (id) => id.endsWith('1') });
    expect(res).toEqual({ scanned: 2, deleted: 1 });
    const list = jest.fn();
    expect(await cleanOrphanImages({ configured: () => false, list })).toEqual({ skipped: 'cloudinary not configured', scanned: 0, deleted: 0 });
    expect(list).not.toHaveBeenCalled();
  });

  test('a failing Cloudinary listing is an error, never a guess', async () => {
    await expect(cleanOrphanImages({ now, configured: () => true, list: async () => { throw new Error('rate limited'); } })).rejects.toThrow('rate limited');
  });

  test('handles more assets than one lookup chunk', async () => {
    const many = Array.from({ length: 1200 }, (_, i) => asset(`restoqr/z/${i}`, 99));
    const res = await cleanOrphanImages({ now, configured: () => true, list: async () => many, destroy: async () => true });
    expect(res).toEqual({ scanned: 1200, deleted: 1200 });
  });
});

describe('the scheduler (fake timers)', () => {
  const silent = { info: () => {}, error: jest.fn() };

  test('asks each job whether it is due on every tick, runs it only when claimed, and records the result', async () => {
    jest.useFakeTimers();
    const run = jest.fn(async () => ({ ok: 1 }));
    const claims = [true, false, true];
    const claim = jest.fn(async () => claims.shift() ?? false);
    const finish = jest.fn(async () => {});
    const { stop } = startJobs({ jobs: [{ name: 'job', everyMs: 1000, run }], tickMs: 1000, claim, finish, log: silent });
    await jest.advanceTimersByTimeAsync(0); // the catch-up tick right after start
    await jest.advanceTimersByTimeAsync(1000);
    await jest.advanceTimersByTimeAsync(1000);
    stop();
    expect(claim).toHaveBeenCalledTimes(3);
    expect(claim).toHaveBeenCalledWith('job', 1000);
    expect(run).toHaveBeenCalledTimes(2);
    expect(finish).toHaveBeenCalledWith('job', { ok: 1 });
  });

  test('a job that throws is logged and tried again later; the server and other jobs carry on', async () => {
    jest.useFakeTimers();
    const bad = jest.fn(async () => { throw new Error('boom'); });
    const good = jest.fn(async () => 'fine');
    const log = { info: jest.fn(), error: jest.fn() };
    const { stop } = startJobs({ jobs: [{ name: 'bad', everyMs: 1, run: bad }, { name: 'good', everyMs: 1, run: good }], tickMs: 500, claim: async () => true, finish: async () => {}, log });
    await jest.advanceTimersByTimeAsync(1000);
    stop();
    expect(bad.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(good.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(log.error).toHaveBeenCalledWith(expect.objectContaining({ job: 'bad', err: 'boom' }), 'job failed');
  });

  test('a run that is still going is never started twice, and stop() ends the timer', async () => {
    jest.useFakeTimers();
    let release;
    const slow = jest.fn(() => new Promise((resolve) => { release = resolve; }));
    const { stop } = startJobs({ jobs: [{ name: 'slow', everyMs: 1, run: slow }], tickMs: 100, claim: async () => true, finish: async () => {}, log: silent });
    await jest.advanceTimersByTimeAsync(1000);
    expect(slow).toHaveBeenCalledTimes(1);
    release({});
    await jest.advanceTimersByTimeAsync(0);
    stop();
    await jest.advanceTimersByTimeAsync(5000);
    expect(slow.mock.calls.length).toBeLessThanOrEqual(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  test('the real job list covers both jobs with sensible intervals', () => {
    expect(JOBS.map((j) => [j.name, j.everyMs])).toEqual([['close-idle-sessions', 15 * 60_000], ['clean-orphan-images', 7 * 24 * 3600_000], ['purge-handled-inquiries', 24 * 3600_000]]);
  });
});

describe('purgeHandledInquiries (D43)', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  const daysAgo = (d) => new Date(now.getTime() - d * 86_400_000);
  const row = (over) => ({ name: 'Rahim', phone: '01711223344', message: 'Please call me back soon.', ...over });

  test('deletes messages handled more than 12 months ago and nothing else', async () => {
    await runUnscoped(async () => {
      await Inquiry.deleteMany({});
      await Inquiry.collection.insertMany([
        row({ status: 'handled', handledAt: daysAgo(400), createdAt: daysAgo(410) }), // old, handled: goes
        row({ status: 'handled', handledAt: daysAgo(300), createdAt: daysAgo(310) }), // handled this year: stays
        row({ status: 'new', createdAt: daysAgo(900) }), // never answered: stays however old
        row({ status: 'read', readAt: daysAgo(800), createdAt: daysAgo(900) }), // read, not handled: stays
      ]);
    });
    expect(await purgeHandledInquiries({ now })).toEqual({ deleted: 1 });
    const left = await runUnscoped(() => Inquiry.find().lean());
    expect(left.map((i) => i.status).sort()).toEqual(['handled', 'new', 'read']);
    expect(await purgeHandledInquiries({ now })).toEqual({ deleted: 0 }); // idempotent
  });
});
