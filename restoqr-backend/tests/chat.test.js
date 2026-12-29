import request from 'supertest';
import { jest } from '@jest/globals';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { startDb, stopDb, clearDb, makeSuperadmin, loginAs, SUPER_EMAIL, SUPER_PASSWORD } from './helpers.js';
import { Inquiry } from '../src/models/Inquiry.js';
import { SiteOffer } from '../src/models/SiteOffer.js';
import { toInquiry } from '../src/models/dto.js';
import { runUnscoped } from '../src/utils/tenantContext.js';
import { issueChatToken, verifyChatToken, decoyChatToken, CHAT_TOKEN_TTL_MS } from '../src/modules/public/chatToken.js';
import { askGemini, buildContents } from '../src/modules/public/chat.service.js';
import { buildSystemPrompt } from '../src/modules/public/chatKnowledge.js';

// D79: the website's chat. It saves the visitor as a lead, hands back a signed token, and answers typed questions through Gemini (mocked here:
// no test ever reaches the network). The visitor's name and phone must never be sent to the model.
const app = createApp();
const START = '/api/v1/public/chat/start';
const MESSAGE = '/api/v1/public/chat/message';
const FORBIDDEN_KEY = /hash|secret|token|totp|password|^ip$/i;
const keysDeep = (o, out = []) => {
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) (out.push(k), keysDeep(v, out));
  return out;
};
const NAME = 'Zubair Chowdhury';
const PHONE = '01712345678';
const good = (over = {}) => ({ name: NAME, phone: '01712-345678', lang: 'bn', ...over });
const count = () => runUnscoped(() => Inquiry.countDocuments());
const KEY = 'test-gemini-key-AIzaSy-not-real';

const realFetch = globalThis.fetch;
const geminiOk = (text = 'RestoQR is a QR ordering service.') => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }] }) });
const mockFetch = (impl = async () => geminiOk()) => {
  const fn = jest.fn(impl);
  globalThis.fetch = fn;
  return fn;
};
const sentBody = (fn, n = 0) => JSON.parse(fn.mock.calls[n][1].body);

const startChat = async (over) => (await request(app).post(START).send(good(over))).body.chatToken;
const ask = (chatToken, over = {}) => request(app).post(MESSAGE).send({ chatToken, message: 'What does RestoQR cost?', ...over });

let superToken;
const savedKey = env.GEMINI_API_KEY;
const savedModel = env.GEMINI_MODEL;

beforeAll(async () => {
  await startDb();
  await clearDb();
  await makeSuperadmin();
  superToken = (await loginAs(request, app, SUPER_EMAIL, SUPER_PASSWORD)).token;
}, 120_000);
afterAll(stopDb);
beforeEach(async () => {
  env.GEMINI_API_KEY = KEY;
  env.GEMINI_MODEL = undefined;
  await runUnscoped(() => Promise.all([Inquiry.deleteMany({}), SiteOffer.deleteMany({})]));
});
afterEach(() => {
  globalThis.fetch = realFetch;
  env.GEMINI_API_KEY = savedKey;
  env.GEMINI_MODEL = savedModel;
});

describe('POST /public/chat/start', () => {
  test('needs no account, saves a chat lead with the phone as digits, and returns only the token', async () => {
    const res = await request(app).post(START).send(good());
    expect(res.status).toBe(201);
    expect(Object.keys(res.body)).toEqual(['chatToken']);
    expect(typeof res.body.chatToken).toBe('string');
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(NAME);
    expect(text).not.toContain(PHONE);
    const [row] = await runUnscoped(() => Inquiry.find().lean());
    expect(row).toMatchObject({ name: NAME, phone: PHONE, source: 'chat', message: 'Chat started', status: 'new', lang: 'bn' });
    expect(row.restaurantName).toBeUndefined();
    expect(verifyChatToken(res.body.chatToken)).toEqual({ inquiryId: String(row._id) });
  });

  test('the same person starting again within 10 minutes keeps the one lead (and the one token holder)', async () => {
    const a = await request(app).post(START).send(good());
    const b = await request(app).post(START).send(good());
    expect(await count()).toBe(1);
    expect(verifyChatToken(a.body.chatToken).inquiryId).toBe(verifyChatToken(b.body.chatToken).inquiryId);
    await request(app).post(START).send(good({ phone: '01899-000111' }));
    expect(await count()).toBe(2);
  });

  test('the hidden trap field: a bot is told it worked, nothing is stored, and its token is refused', async () => {
    const res = await request(app).post(START).send(good({ website: 'http://spam.example' }));
    expect(res.status).toBe(201);
    expect(Object.keys(res.body)).toEqual(['chatToken']);
    expect(await count()).toBe(0);
    const fetchSpy = mockFetch();
    const q = await ask(res.body.chatToken);
    expect(q.status).toBe(401);
    expect(q.body.error.code).toBe('TOKEN_INVALID');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test.each([
    ['a one-letter name', { name: 'R' }],
    ['a name over 80 characters', { name: 'x'.repeat(81) }],
    ['a phone with letters', { phone: '0171abc2233' }],
    ['a phone that is too short', { phone: '12345' }],
    ['a phone that is too long', { phone: '1'.repeat(16) }],
    ['a missing phone', { phone: undefined }],
    ['an unknown language', { lang: 'fr' }],
    ['an unknown field', { message: 'hello there, this is not allowed here' }],
  ])('rejects %s with VALIDATION_ERROR and stores nothing', async (_n, over) => {
    const res = await request(app).post(START).send(good(over));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await count()).toBe(0);
  });

  test('accepts the 2 and 80 character name limits and the 8 and 15 digit phone limits', async () => {
    for (const over of [{ name: 'Ra' }, { name: 'x'.repeat(80) }, { phone: '12345678' }, { phone: '123456789012345' }]) {
      expect((await request(app).post(START).send(good(over))).status).toBe(201);
    }
  });
});

describe('the chat token', () => {
  const id = '64b7f0c2a1b2c3d4e5f60718';

  test('a fresh token verifies and carries only the lead id', () => {
    expect(verifyChatToken(issueChatToken(id))).toEqual({ inquiryId: id });
  });

  test('a tampered payload, a tampered signature, a cut token and garbage are all refused', () => {
    const [payload, sig] = issueChatToken(id).split('.');
    const forged = Buffer.from(JSON.stringify({ inquiryId: '64b7f0c2a1b2c3d4e5f60719', exp: Math.floor(Date.now() / 1000) + 99999 })).toString('base64url');
    const flipped = `${sig.slice(0, -2)}${sig.slice(-2) === 'AA' ? 'BB' : 'AA'}`;
    for (const bad of [`${forged}.${sig}`, `${payload}.${flipped}`, `${payload}.`, payload, `${payload}.${sig}.x`, 'not a token', '', 'a.b', null, undefined, 42, `${payload}.${sig}`.repeat(10)]) {
      expect(() => verifyChatToken(bad)).toThrow(expect.objectContaining({ status: 401, code: 'TOKEN_INVALID' }));
    }
  });

  test('a token is refused after two hours, and a decoy is never accepted', () => {
    const now = Date.now();
    const old = issueChatToken(id, now - CHAT_TOKEN_TTL_MS - 1000);
    expect(() => verifyChatToken(old, now)).toThrow(expect.objectContaining({ code: 'TOKEN_INVALID' }));
    const almost = issueChatToken(id, now - CHAT_TOKEN_TTL_MS + 60_000);
    expect(verifyChatToken(almost, now)).toEqual({ inquiryId: id });
    expect(() => verifyChatToken(decoyChatToken())).toThrow(expect.objectContaining({ code: 'TOKEN_INVALID' }));
  });

  test('over HTTP: tampered and expired tokens are 401 TOKEN_INVALID and never reach the model', async () => {
    const fetchSpy = mockFetch();
    const real = await startChat();
    const [payload, sig] = real.split('.');
    const expired = issueChatToken(id, Date.now() - CHAT_TOKEN_TTL_MS - 5000);
    for (const bad of [`${payload}x.${sig}`, `${payload}.${sig.slice(1)}`, expired, 'x'.repeat(20)]) {
      const res = await ask(bad);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('TOKEN_INVALID');
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test('a token is not an access token, and an access-style JWT is not a chat token', async () => {
    const jwtLike = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${Buffer.from(`{"sub":"x","inquiryId":"${id}","exp":9999999999}`).toString('base64url')}.sig`;
    expect((await ask(jwtLike)).status).toBe(401);
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${issueChatToken(id)}`);
    expect(res.status).toBe(401);
  });
});

describe('POST /public/chat/message', () => {
  test('sends the question to Gemini and returns only the reply', async () => {
    const fetchSpy = mockFetch(async () => geminiOk('RestoQR is a QR ordering service for restaurants.'));
    const res = await ask(await startChat());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reply: 'RestoQR is a QR ordering service for restaurants.' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test('the key travels in a header, never in the URL, and the default model is used', async () => {
    const fetchSpy = mockFetch();
    await ask(await startChat());
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    expect(url).not.toContain(KEY);
    expect(url).not.toMatch(/[?&]key=/);
    expect(init.method).toBe('POST');
    expect(init.headers['x-goog-api-key']).toBe(KEY);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.body).not.toContain(KEY);
  });

  test('GEMINI_MODEL picks the model', async () => {
    env.GEMINI_MODEL = 'gemini-custom-9';
    const fetchSpy = mockFetch();
    await ask(await startChat());
    expect(fetchSpy.mock.calls[0][0]).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-custom-9:generateContent');
    expect(sentBody(fetchSpy).generationConfig.thinkingConfig).toBeUndefined(); // only the 2.5 flash family gets the thinking switch
  });

  test('the 2.5 flash family gets thinking switched off, so the whole token cap is answer', async () => {
    env.GEMINI_MODEL = 'gemini-2.5-flash';
    const fetchSpy = mockFetch();
    await ask(await startChat());
    expect(sentBody(fetchSpy).generationConfig).toMatchObject({ maxOutputTokens: 1600, thinkingConfig: { thinkingBudget: 0 } });
  });

  test('uses a low temperature and the 1600-token cap, and carries the grounding rules', async () => {
    const fetchSpy = mockFetch();
    await ask(await startChat(), { message: 'কত টাকা লাগবে?' });
    const body = sentBody(fetchSpy);
    expect(body.generationConfig).toMatchObject({ maxOutputTokens: 1600, temperature: 0.3 });
    expect(body.generationConfig.thinkingConfig).toBeUndefined(); // the default model does not need the switch (only the 2.5 flash family does)
    const system = body.systemInstruction.parts[0].text;
    expect(system).toMatch(/automated assistant/);
    expect(system).toMatch(/Never invent a price/);
    expect(system).toMatch(/NOT BUILT YET/);
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'কত টাকা লাগবে?' }] }]);
  });

  test("the prompt carries today's regular fee, or the running offer with its end date", async () => {
    const fetchSpy = mockFetch();
    await ask(await startChat());
    expect(sentBody(fetchSpy).systemInstruction.parts[0].text).toContain(`${(env.SUBSCRIPTION_FEE_PAISA / 100).toLocaleString('en-US')} taka per month per restaurant (no offer is running right now)`);

    await runUnscoped(() => SiteOffer.create({ active: true, regularPaisa: 199900, offerPaisa: 99900, endsAt: new Date(Date.now() + 5 * 86_400_000), startedAt: new Date() }));
    await ask(await startChat({ phone: '01811-222333' }));
    const text = sentBody(fetchSpy, 1).systemInstruction.parts[0].text;
    expect(text).toContain('999 taka per month per restaurant');
    expect(text).toContain('regular price is 1,999 taka');
    expect(text).toMatch(/ends on \d{1,2} [A-Z][a-z]+ \d{4}/); // in words, as the prompt's own rules ask the model to write dates
  });

  test("the visitor's name, phone and token are NEVER sent to the model", async () => {
    const fetchSpy = mockFetch();
    const token = await startChat();
    await ask(token, { history: [{ role: 'user', text: 'hello' }, { role: 'assistant', text: 'Hi, I am the RestoQR assistant.' }] });
    const [url, init] = fetchSpy.mock.calls[0];
    const everything = `${url}\n${JSON.stringify(init)}`;
    for (const secret of [NAME, 'Zubair', 'Chowdhury', PHONE, '01712-345678', '345678', token, token.split('.')[1]]) expect(everything).not.toContain(secret);
  });

  test('the system prompt builder never takes personal data and handles an unreadable fee', () => {
    expect(buildSystemPrompt.length).toBe(1); // one argument: { fee, lang }, nothing about the visitor
    expect(buildSystemPrompt({ fee: null })).toMatch(/Do not quote any monthly price/);
    expect(buildSystemPrompt({ fee: { amountPaisa: 199900, regularPaisa: 199900, offer: null } })).toContain('1,999 taka');
  });

  test('without GEMINI_API_KEY the answer is "unavailable" and nothing is called', async () => {
    env.GEMINI_API_KEY = undefined;
    const fetchSpy = mockFetch();
    const res = await ask(await startChat());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reply: null, unavailable: true });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test.each([
    ['an upstream 500', async () => ({ ok: false, status: 500, json: async () => ({ error: { message: 'internal: secret upstream detail' } }) })],
    ['an upstream 429', async () => ({ ok: false, status: 429, json: async () => ({}) })],
    ['an upstream 400 (bad key)', async () => ({ ok: false, status: 400, json: async () => ({ error: { message: 'API key not valid' } }) })],
    ['a network failure', async () => Promise.reject(new TypeError('fetch failed'))],
    ['an aborted call', async () => Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))],
    ['a blocked prompt', async () => ({ ok: true, status: 200, json: async () => ({ promptFeedback: { blockReason: 'SAFETY' } }) })],
    ['a blocked answer', async () => ({ ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: 'SAFETY' }] }) })],
    ['no candidates', async () => ({ ok: true, status: 200, json: async () => ({ candidates: [] }) })],
    ['an empty answer', async () => geminiOk('   ')],
    ['a body that is not JSON', async () => ({ ok: true, status: 200, json: async () => Promise.reject(new SyntaxError('bad json')) })],
  ])('%s answers 200 {reply: null, unavailable: true} and leaks nothing', async (_n, impl) => {
    mockFetch(impl);
    const res = await ask(await startChat());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reply: null, unavailable: true });
    expect(JSON.stringify(res.body)).not.toMatch(/secret upstream|API key/);
  });

  test('the call is aborted after the timeout (short timeout here, 12 s in production)', async () => {
    const fetchSpy = mockFetch((_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))));
    const started = Date.now();
    const out = await askGemini({ systemPrompt: 'x', contents: [{ role: 'user', parts: [{ text: 'hi' }] }] }, { timeoutMs: 40 });
    expect(out).toBeNull();
    expect(Date.now() - started).toBeLessThan(2000);
    expect(fetchSpy.mock.calls[0][1].signal.aborted).toBe(true);
  });

  describe('message and history', () => {
    test.each([
      ['1 character', 'a', 400],
      ['2 characters', 'ab', 200],
      ['500 characters', 'x'.repeat(500), 200],
      ['501 characters', 'x'.repeat(501), 400],
      ['only spaces around one character', '   a   ', 400],
      ['empty', '', 400],
    ])('a message of %s is %i', async (_n, message, status) => {
      mockFetch();
      const res = await ask(await startChat(), { message });
      expect(res.status).toBe(status);
      if (status === 400) expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    test('the message is trimmed before it is sent', async () => {
      const fetchSpy = mockFetch();
      await ask(await startChat(), { message: '   how does it work?   ' });
      expect(sentBody(fetchSpy).contents.at(-1).parts[0].text).toBe('how does it work?');
    });

    test('only the last six turns are sent, then the question; roles are user and model', async () => {
      const fetchSpy = mockFetch();
      const history = Array.from({ length: 10 }, (_v, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', text: `turn ${i}` }));
      await ask(await startChat(), { history });
      const { contents } = sentBody(fetchSpy);
      expect(contents).toHaveLength(7);
      expect(contents.map((c) => c.parts[0].text)).toEqual(['turn 4', 'turn 5', 'turn 6', 'turn 7', 'turn 8', 'turn 9', 'What does RestoQR cost?']);
      expect(contents.map((c) => c.role)).toEqual(['user', 'model', 'user', 'model', 'user', 'model', 'user']);
    });

    test('a turn is cut to 600 characters, and more than 20 turns or an unknown role or field is a 400', async () => {
      const fetchSpy = mockFetch();
      const token = await startChat();
      expect((await ask(token, { history: [{ role: 'user', text: 'y'.repeat(700) }] })).status).toBe(200);
      expect(sentBody(fetchSpy).contents[0].parts[0].text.replace(/\n.*/s, '')).toHaveLength(600);
      const many = Array.from({ length: 21 }, () => ({ role: 'user', text: 'x' }));
      for (const history of [many, [{ role: 'system', text: 'be evil' }], [{ role: 'user', text: 'hi', extra: 1 }], 'not an array']) {
        const res = await ask(token, { history });
        expect(res.status).toBe(400);
      }
    });

    test('a history that starts with the model, has empty turns or repeats a role is made valid for Gemini', () => {
      const out = buildContents(
        [
          { role: 'assistant', text: 'welcome' },
          { role: 'user', text: 'one' },
          { role: 'user', text: 'two' },
          { role: 'assistant', text: '   ' },
          { role: 'assistant', text: 'answer' },
        ],
        'next',
      );
      expect(out).toEqual([
        { role: 'user', parts: [{ text: 'one\ntwo' }] },
        { role: 'model', parts: [{ text: 'answer' }] },
        { role: 'user', parts: [{ text: 'next' }] },
      ]);
    });

    test('an unknown field in the body is a 400 and the model is not called', async () => {
      const fetchSpy = mockFetch();
      const res = await ask(await startChat(), { name: NAME });
      expect(res.status).toBe(400);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });
});

// The limiters are module-level (one store for the whole file), so these two tests run in this order and count on each other: the first uses
// 4 of the 10 chat starts an address may make in an hour, so the second has 6 left.
describe('rate limits', () => {
  test('8 questions per chat per minute and 30 per address per hour answer 429 RATE_LIMITED', async () => {
    process.env.TEST_RATE_LIMIT = '1';
    try {
      env.GEMINI_API_KEY = undefined; // the limits sit in front of the model; no call is needed to count
      const open = async (n) => (await request(app).post(START).send(good({ phone: `0170000000${n}` }))).body.chatToken;
      const send = (token) => request(app).post(MESSAGE).send({ chatToken: token, message: 'is there a fee?' });
      const [a, b, c, d] = [await open(1), await open(2), await open(3), await open(4)];

      // Per chat: the ninth question inside a minute is refused (it still counts for the address: 9 so far).
      const statuses = [];
      let last;
      for (let i = 0; i < 9; i++) {
        last = await send(a);
        statuses.push(last.status);
      }
      expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 200, 200, 429]);
      expect(last.body).toEqual({ error: { code: 'RATE_LIMITED', message: 'Too many attempts, try again later' } });

      // Per address: b and c add 8 each (25), d adds 5 (30). The 31st request from this address is refused although d's own chat is far from its 8.
      for (let i = 0; i < 8; i++) expect((await send(b)).status).toBe(200);
      for (let i = 0; i < 8; i++) expect((await send(c)).status).toBe(200);
      for (let i = 0; i < 5; i++) expect((await send(d)).status).toBe(200);
      const byAddress = await send(d);
      expect(byAddress.status).toBe(429);
      expect(byAddress.body.error.code).toBe('RATE_LIMITED');
    } finally {
      delete process.env.TEST_RATE_LIMIT;
    }
  });

  test('starting a chat is limited to 10 per hour per address', async () => {
    process.env.TEST_RATE_LIMIT = '1';
    try {
      const codes = [];
      for (let i = 0; i < 7; i++) codes.push((await request(app).post(START).send(good({ phone: `017000001${String(i).padStart(2, '0')}` }))).status);
      expect(codes).toEqual([201, 201, 201, 201, 201, 201, 429]); // 4 starts were used by the test above
    } finally {
      delete process.env.TEST_RATE_LIMIT;
    }
  });
});

describe('the lead in the super admin inbox', () => {
  test('the DTO carries `source`, a chat lead reads as chat and an old row without the field reads as contact', async () => {
    await startChat();
    await runUnscoped(() => Inquiry.collection.insertOne({ name: 'Old Row', phone: '01711000000', message: 'an old contact message', lang: 'bn', status: 'new', createdAt: new Date(Date.now() - 1000), updatedAt: new Date() }));
    const res = await request(app).get('/api/v1/super/inquiries').set('Authorization', `Bearer ${superToken}`);
    expect(res.status).toBe(200);
    const bySource = Object.fromEntries(res.body.items.map((i) => [i.name, i.source]));
    expect(bySource).toEqual({ [NAME]: 'chat', 'Old Row': 'contact' });
    expect(res.body.items.find((i) => i.name === NAME).message).toBe('Chat started');
    expect(keysDeep(res.body).filter((k) => FORBIDDEN_KEY.test(k))).toEqual([]);
    const raw = await runUnscoped(() => Inquiry.findOne({ source: 'chat' }).lean());
    expect(Object.keys(toInquiry(raw)).sort()).toEqual(['createdAt', 'email', 'handledAt', 'id', 'lang', 'message', 'name', 'phone', 'readAt', 'restaurantName', 'source', 'status']);
  });

  test('a contact-form message defaults to source contact, and the model refuses any other source', async () => {
    await request(app).post('/api/v1/public/contact').send({ name: 'Rahim Uddin', phone: '01711223344', message: 'আমরা RestoQR চালু করতে চাই।', lang: 'bn' });
    const [row] = await runUnscoped(() => Inquiry.find().lean());
    expect(row.source).toBe('contact');
    await expect(runUnscoped(() => Inquiry.create({ name: 'Bad Source', phone: '01711223344', message: 'a long enough message', source: 'sms' }))).rejects.toThrow();
  });
});
