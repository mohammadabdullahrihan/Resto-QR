import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, bearer } from './helpers.js';
import { seedWorld } from './apiWorld.js';
import { Feedback } from '../src/models/Feedback.js';
import { toFeedback, toGuestFeedback } from '../src/models/dto.js';
import { runWithTenant, runUnscoped } from '../src/utils/tenantContext.js';

// D94: a guest rates an order (1-5 stars, a few words). One per order, anonymous, read only by the owner and manager,
// and never visible across restaurants.
const app = createApp();
let A;
let B;

const rate = (token, orderId, body) => request(app).post(`/api/v1/public/orders/${orderId}/feedback`).set(bearer(token)).send(body);
const list = (token, query = '') => request(app).get(`/api/v1/feedback${query}`).set(bearer(token));
const summary = (token) => request(app).get('/api/v1/feedback/summary').set(bearer(token));

beforeAll(async () => {
  await startDb();
  await clearDb();
  A = await seedWorld(app, 'alpha');
  B = await seedWorld(app, 'beta');
}, 180_000);
afterAll(stopDb);
beforeEach(async () => {
  await runUnscoped(() => Feedback.deleteMany({}));
});

describe('POST /public/orders/:id/feedback', () => {
  test('a guest rates their paid order, even with the token of the party that has since paid', async () => {
    const res = await rate(A.guestToken, A.ids.orderId, { rating: 5, comment: '  খুব ভালো  ' });
    expect(res.status).toBe(201);
    expect(res.body.feedback).toMatchObject({ rating: 5, comment: 'খুব ভালো' });
    expect(Object.keys(res.body.feedback).sort()).toEqual(['at', 'comment', 'id', 'rating']); // nothing else leaves
  });

  test('sending it again is the same row: 200, the first answer, nothing changed', async () => {
    const first = await rate(A.guestToken, A.ids.orderId, { rating: 4 });
    const again = await rate(A.guestToken, A.ids.orderId, { rating: 1, comment: 'changed my mind' });
    expect(first.status).toBe(201);
    expect(again.status).toBe(200);
    expect(again.body.feedback).toMatchObject({ id: first.body.feedback.id, rating: 4, comment: null });
    expect(await runUnscoped(() => Feedback.countDocuments({}))).toBe(1);
  });

  test('two taps in the same instant still make one row', async () => {
    const [a, b] = await Promise.all([rate(A.guestToken, A.ids.orderId, { rating: 3 }), rate(A.guestToken, A.ids.orderId, { rating: 3 })]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(await runUnscoped(() => Feedback.countDocuments({}))).toBe(1);
  });

  test('an order that has not been served yet cannot be rated: 409 ORDER_STATE_INVALID', async () => {
    const res = await rate(A.openGuestToken, A.ids.openOrderId, { rating: 5 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ORDER_STATE_INVALID');
    expect(await runUnscoped(() => Feedback.countDocuments({}))).toBe(0);
  });

  test.each([
    ['no stars', {}],
    ['zero stars', { rating: 0 }],
    ['six stars', { rating: 6 }],
    ['half a star', { rating: 3.5 }],
    ['stars as text', { rating: '5' }],
    ['a comment over 300 characters', { rating: 5, comment: 'x'.repeat(301) }],
    ['an unknown field (no name or phone is ever taken)', { rating: 5, phone: '01711111111' }],
  ])('refuses %s', async (_name, body) => {
    const res = await rate(A.guestToken, A.ids.orderId, body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('an empty comment is stored as no comment', async () => {
    const res = await rate(A.guestToken, A.ids.orderId, { rating: 2, comment: '   ' });
    expect(res.status).toBe(201);
    expect(res.body.feedback.comment).toBeNull();
  });

  test("another restaurant's order is a 404, and a made-up id too; nothing is written", async () => {
    expect((await rate(B.guestToken, A.ids.orderId, { rating: 5 })).status).toBe(404);
    expect((await rate(A.guestToken, B.ids.orderId, { rating: 5 })).status).toBe(404);
    expect((await rate(A.guestToken, '000000000000000000000001', { rating: 5 })).status).toBe(404);
    expect(await runUnscoped(() => Feedback.countDocuments({}))).toBe(0);
  });

  test("a guest cannot rate the table's other party's order (the open one belongs to the second party)", async () => {
    expect((await rate(A.openGuestToken, A.ids.orderId, { rating: 5 })).status).toBe(404);
  });
});

describe('GET /feedback and /feedback/summary (owner, manager)', () => {
  test('the owner reads the rating with its order and table, and the summary adds up', async () => {
    await rate(A.guestToken, A.ids.orderId, { rating: 4, comment: 'ঝাল একটু বেশি' });
    const res = await list(A.owner.token);
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({ rating: 4, comment: 'ঝাল একটু বেশি', tableLabel: 'alpha-SECRET-table', orderId: A.ids.orderId });
    expect(res.body.items[0].orderNo).toBeGreaterThan(0);
    expect(res.body.nextCursor).toBeNull();

    const sum = await summary(A.manager.token);
    expect(sum.status).toBe(200);
    expect(sum.body.summary).toEqual({ count: 1, average: 4, stars: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 0 } });
  });

  test('the average has one decimal, and an empty restaurant says null, not zero', async () => {
    expect((await summary(A.owner.token)).body.summary).toEqual({ count: 0, average: null, stars: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
    await runWithTenant(A.restaurant._id, () =>
      Feedback.create([5, 4, 4].map((rating, n) => ({ orderId: `00000000000000000000000${n + 1}`, tableId: A.ids.tableId, orderNo: n + 1, rating })), { ordered: true }),
    );
    expect((await summary(A.owner.token)).body.summary).toMatchObject({ count: 3, average: 4.3 });
  });

  test('pages are newest first and the cursor continues where the page stopped', async () => {
    await runWithTenant(A.restaurant._id, () =>
      Feedback.create([1, 2, 3].map((rating) => ({ orderId: `00000000000000000000000${rating}`, tableId: A.ids.tableId, orderNo: rating, rating })), { ordered: true }),
    );
    const first = await list(A.owner.token, '?limit=2');
    expect(first.body.items.map((f) => f.rating)).toEqual([3, 2]);
    expect(first.body.nextCursor).toBe(first.body.items[1].id);
    const second = await list(A.owner.token, `?limit=2&cursor=${first.body.nextCursor}`);
    expect(second.body.items.map((f) => f.rating)).toEqual([1]);
    expect(second.body.nextCursor).toBeNull();
    expect((await list(A.owner.token, '?limit=0')).status).toBe(400);
    expect((await list(A.owner.token, '?cursor=nope')).status).toBe(400);
  });

  test("another restaurant's owner never sees it, in the list or in the numbers", async () => {
    await rate(A.guestToken, A.ids.orderId, { rating: 5, comment: 'alpha-only words' });
    const theirs = await list(B.owner.token);
    expect(theirs.body.items).toEqual([]);
    expect(JSON.stringify(theirs.body)).not.toContain('alpha');
    expect((await summary(B.owner.token)).body.summary.count).toBe(0);
  });

  test('the owner view has no identity to leak: no restaurant id, address, name or phone', () => {
    const row = { _id: 'f1', restaurantId: 'r1', orderId: 'o1', tableId: 't1', orderNo: 7, tableLabel: '5', rating: 5, comment: 'ok', createdAt: new Date(), ip: '1.2.3.4', phone: '017' };
    expect(Object.keys(toFeedback(row)).sort()).toEqual(['comment', 'createdAt', 'id', 'orderId', 'orderNo', 'rating', 'tableLabel']);
    expect(Object.keys(toGuestFeedback(row)).sort()).toEqual(['at', 'comment', 'id', 'rating']);
  });
});
