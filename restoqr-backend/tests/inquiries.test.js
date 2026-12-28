import request from 'supertest';
import { createApp } from '../src/app.js';
import { startDb, stopDb, clearDb, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD } from './helpers.js';
import { seedWorld, tokensOf } from './apiWorld.js';
import { Inquiry } from '../src/models/Inquiry.js';
import { toInquiry } from '../src/models/dto.js';
import { runUnscoped } from '../src/utils/tenantContext.js';

// D43: the website's contact form stores a message, the super admin reads and files it. Nobody else can.
const app = createApp();
const FORBIDDEN_KEY = /hash|secret|token|totp|password|^ip$/i;
const keysDeep = (o, out = []) => {
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) (out.push(k), keysDeep(v, out));
  return out;
};
const good = (over = {}) => ({ name: 'Rahim Uddin', phone: '01711-223344', email: 'rahim@example.test', restaurantName: 'Padma Bhoj', message: 'আমরা আমাদের রেস্টুরেন্টে RestoQR চালু করতে চাই।', lang: 'bn', ...over });
const count = () => runUnscoped(() => Inquiry.countDocuments());
let tokens;
let superToken;

beforeAll(async () => {
  await startDb();
  await clearDb();
  const world = await seedWorld(app, 'alpha');
  await makeSuperadmin();
  tokens = tokensOf(world);
  superToken = (await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD)).token;
}, 120_000);
afterAll(stopDb);
beforeEach(() => runUnscoped(() => Inquiry.deleteMany({})));

describe('POST /public/contact', () => {
  test('needs no token, stores the message with the phone as digits, and echoes nothing', async () => {
    const res = await request(app).post('/api/v1/public/contact').send(good());
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ received: true });
    const [row] = await runUnscoped(() => Inquiry.find().lean());
    expect(row).toMatchObject({ name: 'Rahim Uddin', phone: '01711223344', email: 'rahim@example.test', restaurantName: 'Padma Bhoj', status: 'new', lang: 'bn' });
  });

  test('email and restaurant name are optional (empty strings count as missing)', async () => {
    const res = await request(app).post('/api/v1/public/contact').send(good({ email: '', restaurantName: '  ' }));
    expect(res.status).toBe(201);
    const [row] = await runUnscoped(() => Inquiry.find().lean());
    expect(row.email).toBeUndefined();
    expect(row.restaurantName).toBeUndefined();
  });

  test.each([
    ['a one-letter name', { name: 'R' }],
    ['a phone with letters', { phone: '0171abc2233' }],
    ['a phone that is too short', { phone: '12345' }],
    ['a bad email', { email: 'not-an-email' }],
    ['a message under 10 characters', { message: 'short' }],
    ['a message over 1000 characters', { message: 'x'.repeat(1001) }],
    ['an unknown field', { role: 'superadmin' }],
    ['an unknown language', { lang: 'fr' }],
  ])('rejects %s with VALIDATION_ERROR and stores nothing', async (_n, over) => {
    const res = await request(app).post('/api/v1/public/contact').send(good(over));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await count()).toBe(0);
  });

  test('the hidden trap field: a bot that fills it is told it worked, and nothing is stored', async () => {
    const res = await request(app).post('/api/v1/public/contact').send(good({ website: 'http://spam.example' }));
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ received: true });
    expect(await count()).toBe(0);
  });

  test('the same phone and message sent twice within minutes is stored once', async () => {
    await request(app).post('/api/v1/public/contact').send(good());
    const again = await request(app).post('/api/v1/public/contact').send(good());
    expect(again.status).toBe(201);
    expect(await count()).toBe(1);
    await request(app).post('/api/v1/public/contact').send(good({ message: 'একটি ভিন্ন বার্তা, আরও কিছু জানতে চাই।' }));
    expect(await count()).toBe(2);
  });

  test('control characters are stripped from what is stored', async () => {
    await request(app).post('/api/v1/public/contact').send(good({ message: 'Hello\u0000 there\u0007, call me back please.' }));
    const [row] = await runUnscoped(() => Inquiry.find().lean());
    expect(row.message).toBe('Hello there, call me back please.');
  });

  test('is rate limited per address: the sixth message in an hour gets 429 RATE_LIMITED', async () => {
    process.env.TEST_RATE_LIMIT = '1';
    try {
      const app2 = createApp(); // a fresh limiter store
      const codes = [];
      for (let i = 0; i < 6; i++) codes.push((await request(app2).post('/api/v1/public/contact').send(good({ message: `message number ${i} with enough length` }))).status);
      expect(codes).toEqual([201, 201, 201, 201, 201, 429]);
    } finally {
      delete process.env.TEST_RATE_LIMIT;
    }
  });
});

describe('the super admin inbox', () => {
  const seed = async () => {
    for (const n of ['One', 'Two', 'Three']) await request(app).post('/api/v1/public/contact').send(good({ name: `Person ${n}`, message: `A message from person ${n}, please call.` }));
  };

  test('lists newest first with counts, filters by status and pages with a cursor', async () => {
    await seed();
    const all = await request(app).get('/api/v1/super/inquiries').set('Authorization', `Bearer ${superToken}`);
    expect(all.status).toBe(200);
    expect(all.body.items.map((i) => i.name)).toEqual(['Person Three', 'Person Two', 'Person One']);
    expect(all.body.counts).toEqual({ new: 3, read: 0, handled: 0 });
    const page = await request(app).get('/api/v1/super/inquiries?limit=2').set('Authorization', `Bearer ${superToken}`);
    expect(page.body.items).toHaveLength(2);
    expect(page.body.nextCursor).toBeTruthy();
    const rest = await request(app).get(`/api/v1/super/inquiries?limit=2&cursor=${page.body.nextCursor}`).set('Authorization', `Bearer ${superToken}`);
    expect(rest.body.items.map((i) => i.name)).toEqual(['Person One']);
    expect(rest.body.nextCursor).toBeNull();
  });

  test('marking read and handled sets the times and moves the counts; "new" clears them', async () => {
    await seed();
    const { body } = await request(app).get('/api/v1/super/inquiries').set('Authorization', `Bearer ${superToken}`);
    const id = body.items[0].id;
    const read = await request(app).patch(`/api/v1/super/inquiries/${id}`).set('Authorization', `Bearer ${superToken}`).send({ status: 'read' });
    expect(read.body.inquiry).toMatchObject({ status: 'read', handledAt: null });
    expect(read.body.inquiry.readAt).toBeTruthy();
    const handled = await request(app).patch(`/api/v1/super/inquiries/${id}`).set('Authorization', `Bearer ${superToken}`).send({ status: 'handled' });
    expect(handled.body.inquiry.handledAt).toBeTruthy();
    const counts = (await request(app).get('/api/v1/super/inquiries').set('Authorization', `Bearer ${superToken}`)).body.counts;
    expect(counts).toEqual({ new: 2, read: 0, handled: 1 });
    const filtered = await request(app).get('/api/v1/super/inquiries?status=handled').set('Authorization', `Bearer ${superToken}`);
    expect(filtered.body.items.map((i) => i.id)).toEqual([id]);
    const back = await request(app).patch(`/api/v1/super/inquiries/${id}`).set('Authorization', `Bearer ${superToken}`).send({ status: 'new' });
    expect(back.body.inquiry).toMatchObject({ status: 'new', readAt: null, handledAt: null });
  });

  test('an unknown id is 404, a bad status is 400', async () => {
    const ghost = await request(app).patch('/api/v1/super/inquiries/000000000000000000000001').set('Authorization', `Bearer ${superToken}`).send({ status: 'read' });
    expect(ghost.status).toBe(404);
    const bad = await request(app).patch('/api/v1/super/inquiries/000000000000000000000001').set('Authorization', `Bearer ${superToken}`).send({ status: 'deleted' });
    expect(bad.status).toBe(400);
  });

  test('no restaurant staff token, no customer and no anonymous caller can read or change the inbox', async () => {
    await seed();
    for (const role of ['owner', 'manager', 'cashier', 'waiter', 'kitchen']) {
      expect((await request(app).get('/api/v1/super/inquiries').set('Authorization', `Bearer ${tokens[role]}`)).status).toBe(403);
    }
    expect((await request(app).get('/api/v1/super/inquiries')).status).toBe(401);
    expect((await request(app).patch('/api/v1/super/inquiries/000000000000000000000001').send({ status: 'read' })).status).toBe(401);
  });

  test('the DTO is an allowlist: no internal field, hash, token or address leaves the server', async () => {
    await seed();
    const { body } = await request(app).get('/api/v1/super/inquiries').set('Authorization', `Bearer ${superToken}`);
    expect(Object.keys(body.items[0]).sort()).toEqual(['createdAt', 'email', 'handledAt', 'id', 'lang', 'message', 'name', 'phone', 'readAt', 'restaurantName', 'source', 'status']);
    expect(keysDeep(body).filter((k) => FORBIDDEN_KEY.test(k))).toEqual([]);
    const raw = await runUnscoped(() => Inquiry.findOne().lean());
    expect(Object.keys(toInquiry(raw))).not.toContain('__v');
  });

  test('the inquiry is platform data: no restaurantId on the document', async () => {
    await seed();
    const raw = await runUnscoped(() => Inquiry.findOne().lean());
    expect(raw.restaurantId).toBeUndefined();
  });
});
