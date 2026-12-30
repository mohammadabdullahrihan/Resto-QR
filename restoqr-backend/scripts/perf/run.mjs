// Performance and correctness-under-load check (docs/06_Plan.md P4-20, budgets in docs/04_TRD.md §8.2).
//   npm run perf            -> full run (about 2 minutes, a few hundred MB of RAM)
//   npm run perf -- --quick -> a third of the load, for a smoke test of this script
//
// Self-contained like the tests: an in-memory MongoDB replica set (7.0.14), the demo restaurant from the real seed
// plus 24 more tables (30 in all), the real app in a child process on an ephemeral port, autocannon as the load
// generator, then database assertions that no write was lost, duplicated or mis-added.
// Exit code 1 when a p95 budget is missed, any 5xx / connection error / unexpected status happened, or an assertion fails.
import './env.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import autocannon from 'autocannon';
import { io as socketClient } from 'socket.io-client';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from '../../src/config/mongoose.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(here, '..', '..', 'src');
for (const f of fs.readdirSync(path.join(srcDir, 'models')).filter((n) => n.endsWith('.js'))) await import(pathToFileURL(path.join(srcDir, 'models', f)).href);
const { seedDemoRestaurant, DEMO_PASSWORD, DEMO_PINS } = await import('../../src/scripts/seedData.js');
const { runUnscoped } = await import('../../src/utils/tenantContext.js');
const { computeTotals } = await import('../../src/utils/pricing.js');
const { Order } = await import('../../src/models/Order.js');
const { Payment } = await import('../../src/models/Payment.js');
const { TableSession } = await import('../../src/models/TableSession.js');
const { Counter } = await import('../../src/models/Counter.js');
const { MenuItem } = await import('../../src/models/MenuItem.js');
const { Table } = await import('../../src/models/Table.js');

// ---- configuration ---------------------------------------------------------------------------------------------

const QUICK = process.argv.includes('--quick');
const SCALE = QUICK ? 3 : 1;
const TABLES = 30;
const BUDGET_MS = { read: 300, write: 500, socket: 2000 }; // docs/04_TRD.md §8.2 (p95, excluding network)
const REALISTIC = { seconds: Math.ceil(30 / SCALE), secondsPerOrder: 6 }; // one order per table every 6 s = 5 orders/s in all, over 100x what a busy 30-table pilot sees (about 0.03/s)
const STRESS = { seconds: Math.ceil(30 / SCALE) }; // closed loop: every table sends its next order the moment the last one is answered
const DUP = { seconds: Math.ceil(12 / SCALE), connectionsPerTable: 4, windowMs: 3000 }; // 4 connections per table fire together every second; each id is re-sent for 3 s
// The p95 budgets are "at pilot load" (04 §8.2): they gate the realistic and lifecycle scenarios. The duplicate storm and the closed-loop stress
// scenario are far beyond any pilot, so their latency is reported but only errors, 5xx and the database assertions fail the run.
// PERF_GATE_ALL=1 gates every scenario.
const GATE_ALL = process.env.PERF_GATE_ALL === '1';
const GATED_SCENARIOS = new Set(['baseline', 'realistic', 'lifecycle']);
const WARM_ORDERS = 40;

// autocannon's stop() can leave a timer with a -1 ms delay; Node warns about it, which is noise here.
const emitWarning = process.emitWarning;
process.emitWarning = (w, ...rest) => (String(w).includes('negative number') ? undefined : emitWarning.call(process, w, ...rest));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (n) => Math.floor(Math.random() * n);
const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] : 0);
const fmt = (ms) => (ms >= 100 ? ms.toFixed(0) : ms.toFixed(1));

// ---- setup -----------------------------------------------------------------------------------------------------

let mongod;
let child;
let base;
const failures = [];
const fail = (msg) => {
  failures.push(msg);
  console.error(`  FAIL ${msg}`);
};

async function cleanup() {
  try {
    child?.kill('SIGTERM');
  } catch {
    /* already gone */
  }
  await mongoose.disconnect().catch(() => {});
  await mongod?.stop().catch(() => {});
}
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    await cleanup();
    process.exit(130);
  });
}

/** CPU time the API process has used so far (user + system, ms): independent of how busy the rest of the machine is. */
function serverCpuMs() {
  return new Promise((resolve) => {
    const onMsg = (m) => {
      if (m?.cpu) {
        child.off('message', onMsg);
        resolve((m.cpu.user + m.cpu.system) / 1000);
      }
    };
    child.on('message', onMsg);
    child.send('cpu');
  });
}

/** Wait until the orders table stops growing: requests the generator stopped waiting for are still being processed. */
async function settle() {
  let last = -1;
  let stable = 0;
  while (stable < 3) {
    await sleep(400);
    const n = await runUnscoped(() => Order.countDocuments({}));
    stable = n === last ? stable + 1 : 0;
    last = n;
  }
}

async function waitForIdle() {
  const limit = os.cpus().length / 2;
  for (let i = 0; i < 180 && os.loadavg()[0] > limit; i++) {
    if (i === 0) console.log(`Waiting for the machine to go quiet (load average ${os.loadavg()[0].toFixed(1)} > ${limit}), up to 15 minutes ...`);
    await sleep(5000);
  }
}

async function api(method, p, { token, body } = {}) {
  const res = await fetch(`${base}/api/v1${p}`, {
    method,
    headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body !== undefined && { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const must = (res, status, what) => {
  if (res.status !== status) throw new Error(`setup: ${what} -> ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
};

// ---- load generation -------------------------------------------------------------------------------------------

const JSON_HEADERS = { 'content-type': 'application/json' };
const bearer = (t) => ({ authorization: `Bearer ${t}` });

/**
 * Run autocannon instances in parallel and aggregate latency by group. A spec is
 * { group, kind: 'read'|'write', expect: [status codes that are the designed answer], opts, delayMs?, background? }.
 * `background` instances run until every other instance is done, then are stopped.
 * Latency is taken per response from autocannon's own timer (request written -> response complete), exactly,
 * not from its histogram (which has no p95).
 */
async function load(label, specs) {
  const groups = new Map();
  const cpu0 = await serverCpuMs();
  let unanswered = 0;
  const started = performance.now();
  const stoppers = [];
  const runs = specs.map(async (spec) => {
    if (spec.delayMs) await sleep(spec.delayMs);
    // An instance may rotate through several kinds of request (`spec.tags`); with one request in flight per connection
    // the answer always belongs to the request built last, which `spec.current` names.
    const groupFor = (name, def) => {
      if (!groups.has(name)) groups.set(name, { group: name, kind: def.kind, expect: def.expect, lat: [], status: {}, errors: 0, timeouts: 0, resets: 0 });
      return groups.get(name);
    };
    const g = groupFor(spec.group, spec);
    const inst = autocannon({ url: base, timeout: 30, pipelining: 1, ...spec.opts });
    inst.on('response', (_c, status, _b, ms) => {
      const target = spec.current ? groupFor(spec.current, spec.tags[spec.current]) : g;
      target.lat.push(ms);
      target.status[status] = (target.status[status] ?? 0) + 1;
    });
    if (spec.background) stoppers.push(inst);
    const r = await inst;
    unanswered += Math.max(0, r.requests.sent - (r.requests.total ?? 0));
    g.errors += r.errors;
    g.timeouts += r.timeouts;
    g.resets += r.resets;
  });
  const foreground = Promise.all(runs.filter((_, i) => !specs[i].background));
  const ticker = process.env.PERF_VERBOSE
    ? setInterval(() => console.log(`    ${label} +${Math.round((performance.now() - started) / 1000)}s: ${[...groups.values()].map((g) => `${g.group}=${g.lat.length}`).join(' | ')}`), 5000)
    : null;
  await foreground;
  clearInterval(ticker);
  for (const inst of stoppers) inst.stop();
  await Promise.all(runs);
  const wallS = (performance.now() - started) / 1000;
  const cpuMs = (await serverCpuMs()) - cpu0;
  const rows = [...groups.values()].map((g) => summarize(label, g, wallS));
  const answered = rows.reduce((n, r) => n + r.n, 0);
  for (const r of rows) Object.assign(r, { unanswered, serverCpuMsPerRequest: answered ? cpuMs / answered : 0 });
  return rows;
}

function summarize(scenario, g, wallS) {
  const sorted = [...g.lat].sort((a, b) => a - b);
  const n = sorted.length;
  let ok = 0;
  let designed4xx = 0;
  let other4xx = 0;
  let fiveXX = 0;
  for (const [code, count] of Object.entries(g.status)) {
    const c = Number(code);
    if (c >= 500) fiveXX += count;
    else if (g.expect.includes(c)) ok += count;
    else if (c >= 400) other4xx += count;
    else other4xx += count; // an unexpected 2xx/3xx is also "not what was designed"
    if (g.expect.includes(c) && c >= 400) designed4xx += count;
  }
  return {
    scenario,
    group: g.group,
    kind: g.kind,
    n,
    reqPerSec: n / wallS,
    p50: pct(sorted, 50),
    p95: pct(sorted, 95),
    p99: pct(sorted, 99),
    max: sorted[n - 1] ?? 0,
    statuses: g.status,
    expected: ok,
    designed4xx,
    unexpected: other4xx,
    serverErrors5xx: fiveXX,
    connectionErrors: g.errors + g.timeouts + g.resets,
    budgetMs: BUDGET_MS[g.kind],
  };
}

/** One instance that works through `items` strictly one after the other (the next request is built only after the answer). */
function sequence(group, kind, expect, items, build, { token, delayMs } = {}) {
  let i = 0;
  const at = () => items[Math.min(i, items.length - 1)];
  return {
    group,
    kind,
    expect,
    delayMs,
    opts: {
      connections: 1,
      amount: items.length,
      requests: [
        {
          setupRequest: (req) => {
            const r = build(at());
            req.method = r.method;
            req.path = `/api/v1${r.path}`;
            req.headers = { ...(r.body !== undefined && JSON_HEADERS), ...(token && bearer(token)) };
            if (r.body !== undefined) req.body = JSON.stringify(r.body);
            return req;
          },
          onResponse: () => {
            i += 1;
          },
        },
      ],
    },
  };
}

const deal = (items, k) => Array.from({ length: k }, (_, j) => items.filter((_x, idx) => idx % k === j)).filter((a) => a.length);

// ---- the run ---------------------------------------------------------------------------------------------------

const world = { tokens: {}, tables: [], items: [] };
const created = { qr: 0, waiter: 0 };
let txBefore;

async function transactionCounters() {
  const s = await mongoose.connection.db.admin().command({ serverStatus: 1 });
  return { started: s.transactions.totalStarted, committed: s.transactions.totalCommitted, aborted: s.transactions.totalAborted };
}

function randomLines() {
  const k = 1 + rnd(4);
  const picked = [...world.items].sort(() => Math.random() - 0.5).slice(0, k);
  return picked.map((it) => ({ menuItemId: it.id, qty: 1 + rnd(3), ...(it.variants.length && Math.random() < 0.5 && { variantId: it.variants[rnd(it.variants.length)].id }) }));
}

async function enterTables() {
  for (const t of world.tables) {
    const res = must(await api('GET', `/public/r/demo/t/${t.qrToken}`), 200, 'QR entry');
    t.guest = res.sessionToken;
    if (!world.items.length) world.items = res.menu.categories.flatMap((c) => c.items).filter((i) => i.isAvailable);
  }
}

const readSpecs = (mode) => {
  const t = world.tokens;
  const closed = mode === 'closed';
  const common = (extra) => ({ connections: 1, ...(closed ? {} : { overallRate: 5 }), duration: closed ? STRESS.seconds : REALISTIC.seconds, ...extra });
  const get = (headers, p) => [{ method: 'GET', path: `/api/v1${p}`, headers }];
  return [
    { group: 'read waiter orders (list)', kind: 'read', expect: [200], opts: common({ requests: get(bearer(t.waiter), '/orders?limit=50') }) },
    { group: 'read waiter inbox (placed)', kind: 'read', expect: [200], opts: common({ requests: get(bearer(t.waiter), '/orders?status=placed&limit=50') }) },
    { group: 'read kitchen board', kind: 'read', expect: [200], opts: common({ requests: get(bearer(t.kitchen), '/kitchen/orders') }) },
    { group: 'read cashier open tables', kind: 'read', expect: [200], opts: common({ requests: get(bearer(t.cashier), '/sessions') }) },
    {
      group: 'read QR entry + menu (public)',
      kind: 'read',
      expect: [200],
      opts: common({ requests: [{ method: 'GET', path: '/', setupRequest: (req) => ({ ...req, path: `/api/v1/public/r/demo/t/${world.tables[rnd(TABLES)].qrToken}` }) }] }),
    },
  ];
};

const placeSpec = (table, opts, delayMs) => ({
  group: 'place order (customer QR)',
  kind: 'write',
  expect: [201],
  delayMs,
  opts: {
    connections: 1,
    ...opts,
    requests: [
      {
        method: 'POST',
        path: '/api/v1/public/orders',
        headers: { ...JSON_HEADERS, ...bearer(table.guest) },
        setupRequest: (req) => {
          req.body = JSON.stringify({ clientOrderId: crypto.randomUUID(), items: randomLines() });
          return req;
        },
      },
    ],
  },
});

/**
 * A table's customers at a realistic pace: one request per second on one connection: place an order,
 * then look at it (the status screen polls) for the next 5 s, i.e. one order every 6 s per table.
 */
function cycleSpec(table, delayMs) {
  const PLACE = 'place order (customer QR)';
  const POLL = 'customer checks own order';
  let step = 0;
  let lastId = null;
  const spec = {
    group: PLACE,
    kind: 'write',
    expect: [201],
    delayMs,
    current: PLACE,
    tags: { [PLACE]: { kind: 'write', expect: [201] }, [POLL]: { kind: 'read', expect: [200] } },
    opts: {
      connections: 1,
      overallRate: 1,
      duration: REALISTIC.seconds,
      requests: [
        {
          setupRequest: (req) => {
            const place = step % REALISTIC.secondsPerOrder === 0 || !lastId;
            spec.current = place ? PLACE : POLL;
            req.headers = { ...bearer(table.guest), ...(place && JSON_HEADERS) };
            if (place) {
              req.method = 'POST';
              req.path = '/api/v1/public/orders';
              req.body = JSON.stringify({ clientOrderId: crypto.randomUUID(), items: randomLines() });
            } else {
              req.method = 'GET';
              req.path = `/api/v1/public/orders/${lastId}`;
              req.body = undefined;
            }
            return req;
          },
          onResponse: (status, body) => {
            if (spec.current === PLACE && status === 201) lastId = JSON.parse(body).order.id;
            step += 1;
          },
        },
      ],
    },
  };
  return spec;
}

/** Nobody else around: one request at a time, as at a real pilot (a handful of orders an hour). */
async function scenarioBaseline() {
  console.log('\n[0/5] Baseline: one request at a time, nobody else on the system');
  const t = world.tokens;
  const n = Math.ceil(40 / SCALE);
  const reads = [
    ['waiter orders (list)', t.waiter, '/orders?limit=50'],
    ['waiter inbox (placed)', t.waiter, '/orders?status=placed&limit=50'],
    ['kitchen board', t.kitchen, '/kitchen/orders'],
    ['cashier open tables', t.cashier, '/sessions'],
  ];
  const specs = [
    sequence('baseline: place order (customer QR)', 'write', [201], Array.from({ length: n }, (_, i) => i), () => ({ method: 'POST', path: '/public/orders', body: { clientOrderId: crypto.randomUUID(), items: randomLines() } }), { token: world.tables[0].guest }),
  ];
  const rows = await load('baseline', specs);
  for (const [name, token, p] of reads) rows.push(...(await load('baseline', [sequence(`baseline: read ${name}`, 'read', [200], Array.from({ length: n }, (_, i) => i), () => ({ method: 'GET', path: p }), { token })])));
  rows.push(...(await load('baseline', [sequence('baseline: read QR entry + menu (public)', 'read', [200], Array.from({ length: n }, (_, i) => i), () => ({ method: 'GET', path: `/public/r/demo/t/${world.tables[1].qrToken}` }), {})])));
  return rows;
}

async function scenarioRealistic() {
  console.log(`\n[1/5] Realistic: ${TABLES} tables, one order every ${REALISTIC.secondsPerOrder} s each (${TABLES / REALISTIC.secondsPerOrder} orders/s in all), for ${REALISTIC.seconds}s, with staff and public reads in parallel`);
  const probe = startSocketProbe(500);
  const rows = await load('realistic', [...world.tables.map((t) => cycleSpec(t, rnd(REALISTIC.secondsPerOrder * 1000))), ...(process.env.PERF_NO_READS ? [] : readSpecs('rate'))]);
  rows.push(await probe.stop('realistic'));
  await settle();
  return rows;
}

async function scenarioDuplicates() {
  console.log(`\n[2/5] Duplicate storm: ${TABLES} tables, ${DUP.connectionsPerTable} connections each, firing together once a second and re-sending the same clientOrderId for ${DUP.windowMs / 1000} s, for ${DUP.seconds}s`);
  const specs = world.tables.map((table) => {
    const ids = new Map();
    const offset = rnd(DUP.windowMs); // tables do not all start a new order in the same instant
    const idFor = (bucket) => ids.get(bucket) ?? (ids.set(bucket, crypto.randomUUID()), ids.get(bucket));
    return {
      group: 'place order, duplicate ids',
      kind: 'write',
      expect: [200, 201],
      delayMs: rnd(200),
      opts: {
        connections: DUP.connectionsPerTable,
        overallRate: DUP.connectionsPerTable, // one request per connection per second
        duration: DUP.seconds,
        requests: [
          {
            method: 'POST',
            path: '/api/v1/public/orders',
            headers: { ...JSON_HEADERS, ...bearer(table.guest) },
            setupRequest: (req) => {
              // Everything a table sends within the same window carries the same order id (and the same lines).
              const bucket = Math.floor((Date.now() + offset) / DUP.windowMs);
              req.body = JSON.stringify({ clientOrderId: idFor(bucket), items: [{ menuItemId: world.items[bucket % world.items.length].id, qty: 1 }] });
              return req;
            },
          },
        ],
      },
    };
  });
  const rows = await load('duplicates', specs);
  await settle();
  return rows;
}

const idsWith = (status) => runUnscoped(() => Order.find({ status }).sort({ placedAt: 1 }).select('_id').lean()).then((rows) => rows.map((r) => String(r._id)));

async function scenarioLifecycle() {
  console.log('\n[3/5] Order lifecycle: confirm -> preparing -> ready -> served -> bill -> pay');
  const t = world.tokens;
  const out = [];
  const K = 10;
  const patch = (suffix, body) => (id) => ({ method: 'PATCH', path: `/orders/${id}/${suffix}`, body });
  const phases = [
    ['confirm order (waiter)', 'placed', t.waiter, patch('confirm', {})],
    ['kitchen: preparing', 'confirmed', t.kitchen, patch('status', { status: 'preparing' })],
    ['kitchen: ready', 'preparing', t.kitchen, patch('status', { status: 'ready' })],
    ['waiter: served', 'ready', t.waiter, patch('status', { status: 'served' })],
  ];
  for (const [group, from, token, build] of phases) {
    const ids = await idsWith(from);
    if (!ids.length) throw new Error(`lifecycle: no orders in status ${from}`);
    const specs = deal(ids, Math.min(K, ids.length)).map((part) => sequence(group, 'write', [200], part, build, { token }));
    out.push(...(await load('lifecycle', specs)));
  }

  const sessions = await runUnscoped(() => TableSession.find({ isOpen: true }).select('_id').lean());
  const billSpecs = deal(sessions.map((s) => String(s._id)), K).map((part) => sequence('bill (cashier)', 'write', [200], part, (id) => ({ method: 'POST', path: `/sessions/${id}/bill` }), { token: t.cashier }));
  out.push(...(await load('lifecycle', billSpecs)));

  const served = await runUnscoped(() => Order.find({ status: 'served' }).sort({ orderNo: 1 }).select('sessionId total').lean());
  const bySession = new Map();
  for (const o of served) bySession.set(String(o.sessionId), [...(bySession.get(String(o.sessionId)) ?? []), o]);
  const jobsBySession = [];
  for (const [sessionId, orders] of bySession) {
    const chunks = [];
    for (let i = 0; i < orders.length; i += 200) chunks.push(orders.slice(i, i + 200)); // the API takes at most 200 orders per payment
    jobsBySession.push(chunks.map((c) => ({ sessionId, orderIds: c.map((o) => String(o._id)), amount: c.reduce((n, o) => n + o.total, 0) })));
  }
  // At most K cashiers at once, each settling their tables one after the other.
  const paySpecs = deal(jobsBySession, Math.min(K, jobsBySession.length)).map((sessionsOfCashier) =>
    sequence('payment (cash)', 'write', [201], sessionsOfCashier.flat(), (j) => ({
      method: 'POST',
      path: '/payments',
      body: { sessionId: j.sessionId, orderIds: j.orderIds, method: 'cash', tendered: j.amount + 100, idempotencyKey: crypto.randomUUID() },
    }), { token: t.cashier }),
  );
  out.push(...(await load('lifecycle', paySpecs)));
  return out;
}

async function checkStaleTokenRefused() {
  // After the bill is paid a table's old QR session may no longer order (designed: 401), a fresh scan may.
  const old = world.tables[0].guest;
  const res = await api('POST', '/public/orders', { token: old, body: { clientOrderId: crypto.randomUUID(), items: [{ menuItemId: world.items[0].id, qty: 1 }] } });
  if (process.env.PERF_VERBOSE && res.status === 201) {
    const ss = await runUnscoped(() => TableSession.find({ tableId: world.tables[0].id }).lean());
    const os_ = await runUnscoped(() => Order.find({ tableId: world.tables[0].id }).select('status sessionId').lean());
    console.log(JSON.stringify({ sessions: ss.map((x) => ({ id: x._id, status: x.status, isOpen: x.isOpen, n: x.orderIds.length })), orders: os_.reduce((a, o) => ({ ...a, [`${o.status}`]: (a[o.status] ?? 0) + 1 }), {}) }));
  }
  if (res.status !== 401 || res.body?.error?.code !== 'TABLE_TOKEN_INVALID') fail(`a paid table's old QR token should be refused with 401 TABLE_TOKEN_INVALID, got ${res.status}`);
  else console.log('  ok   old QR token of a paid table is refused (401 TABLE_TOKEN_INVALID)');
}

/** Order -> kitchen screen latency: a waiter creates a confirmed order, how long until the kitchen socket hears of it. */
function startSocketProbe(intervalMs) {
  const arrivals = new Map();
  const sock = socketClient(base, { auth: { token: world.tokens.kitchen }, transports: ['websocket'], reconnection: false });
  sock.on('order:confirmed', (p) => arrivals.set(p.id, performance.now()));
  const latencies = [];
  let running = true;
  let sent = 0;
  let failed = 0;
  const ready = new Promise((resolve, reject) => {
    sock.on('connect', resolve);
    sock.on('connect_error', reject);
  });
  const loop = (async () => {
    await ready;
    while (running && sent < 600) {
      const table = world.tables[rnd(TABLES)];
      const t0 = performance.now();
      const res = await api('POST', '/orders', { token: world.tokens.waiter, body: { clientOrderId: crypto.randomUUID(), tableId: table.id, items: randomLines() } });
      sent += 1;
      if (res.status !== 201) {
        failed += 1;
      } else {
        created.waiter += 1;
        const id = res.body.order.id;
        for (let w = 0; w < 100 && !arrivals.has(id); w++) await sleep(50);
        if (arrivals.has(id)) latencies.push(arrivals.get(id) - t0);
        else failed += 1;
      }
      await sleep(intervalMs);
    }
  })();
  return {
    async stop(scenario) {
      running = false;
      await loop;
      sock.close();
      const sorted = [...latencies].sort((a, b) => a - b);
      return {
        scenario,
        group: 'order -> kitchen screen (socket)',
        kind: 'socket',
        n: sorted.length,
        reqPerSec: 0,
        p50: pct(sorted, 50),
        p95: pct(sorted, 95),
        p99: pct(sorted, 99),
        max: sorted[sorted.length - 1] ?? 0,
        statuses: { delivered: sorted.length, missing: failed },
        expected: sorted.length,
        designed4xx: 0,
        unexpected: failed,
        serverErrors5xx: 0,
        connectionErrors: 0,
        budgetMs: BUDGET_MS.socket,
      };
    },
  };
}

async function scenarioStress() {
  console.log(`\n[4/5] Stress: ${TABLES} tables ordering back to back for ${STRESS.seconds}s, unthrottled reads in parallel, kitchen-socket probe`);
  await enterTables(); // the paid tables' old tokens are dead; a new party scans again
  const probe = startSocketProbe(250);
  const rows = await load('stress', [...world.tables.map((t) => placeSpec(t, { duration: STRESS.seconds }, rnd(100))), ...readSpecs('closed')]);
  rows.push(await probe.stop('stress'));
  await settle();
  return rows;
}

// ---- correctness after the load --------------------------------------------------------------------------------

async function verify(expectedQrCreated, unanswered) {
  console.log('\n[5/5] Database assertions');
  const checks = [];
  const check = (name, ok, detail = '') => {
    checks.push({ name, ok, detail });
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
    if (!ok) failures.push(`assertion: ${name} ${detail}`);
  };

  const [orders, payments, sessions, counters, menu, tables] = await runUnscoped(async () => [
    await Order.find({}).lean(),
    await Payment.find({}).lean(),
    await TableSession.find({}).lean(),
    await Counter.find({}).lean(),
    await MenuItem.find({}).lean(),
    await Table.find({}).lean(),
  ]);

  // 1. Order numbers: unique and consecutive 1..n per day, and the counter agrees.
  const byDay = new Map();
  for (const o of orders) byDay.set(o.orderDate, [...(byDay.get(o.orderDate) ?? []), o.orderNo]);
  let numberingOk = true;
  const days = [];
  for (const [day, nos] of byDay) {
    nos.sort((a, b) => a - b);
    const consecutive = nos.every((n, i) => n === i + 1);
    const counter = counters.find((c) => c.key === `order:${day}`);
    days.push(`${day}: ${nos.length} orders, counter ${counter?.seq}`);
    if (!consecutive || counter?.seq !== nos.length) numberingOk = false;
  }
  check('order numbers are unique, consecutive from 1 and match the counter, per day', numberingOk, days.join('; '));
  check('every order has a distinct clientOrderId', new Set(orders.map((o) => o.clientOrderId)).size === orders.length);

  // 2. No lost or duplicated writes: every order the API answered 201 exists, and nothing exists beyond those plus the few
  //    requests the generator stopped waiting for when its time ran out (they may or may not have been executed).
  const answered = expectedQrCreated + created.waiter;
  check('orders in the database match the 201 answers (no lost, no duplicated order)', orders.length >= answered && orders.length <= answered + unanswered + 2, `${orders.length} rows; ${answered} answered 201 (incl. ${WARM_ORDERS} warm-up), up to ${unanswered} unanswered in flight at the end of a timed run`);

  // 3. Totals: recomputed from the stored lines with the rates snapshotted on the order, and lines against the menu.
  const menuById = new Map(menu.map((m) => [String(m._id), m]));
  let wrongTotals = 0;
  let wrongPrices = 0;
  for (const o of orders) {
    const t = computeTotals(o.items.map((i) => ({ unitPrice: i.unitPrice, qty: i.qty })), o.vatPercentSnapshot, o.serviceChargePercentSnapshot);
    if (t.subtotal !== o.subtotal || t.vat !== o.vat || t.serviceCharge !== o.serviceCharge || t.total !== o.total || t.discount !== o.discount) wrongTotals += 1;
    for (const i of o.items) {
      const m = menuById.get(String(i.menuItemId));
      const delta = i.variantSnapshot?.priceDelta ?? 0;
      if (!m || i.unitPrice !== m.price + delta || i.lineTotal !== i.unitPrice * i.qty) wrongPrices += 1;
    }
  }
  check('every order total equals computeTotals() of its lines', wrongTotals === 0, `${wrongTotals} wrong of ${orders.length}`);
  check('every line price equals menu price + variant delta (client never sets prices)', wrongPrices === 0, `${wrongPrices} wrong`);

  // 4. Payments: one payment per paid order, amounts add up.
  const paid = orders.filter((o) => o.status === 'paid');
  const payCount = new Map();
  for (const p of payments) for (const id of p.orderIds) payCount.set(String(id), (payCount.get(String(id)) ?? 0) + 1);
  const notOnce = paid.filter((o) => payCount.get(String(o._id)) !== 1).length;
  check('every paid order is in exactly one payment', notOnce === 0, `${paid.length} paid orders, ${payments.length} payments, ${notOnce} not exactly once`);
  check('no payment covers an order that is not paid', payments.every((p) => p.orderIds.every((id) => orders.find((o) => String(o._id) === String(id))?.status === 'paid')) || false);
  const orderById = new Map(orders.map((o) => [String(o._id), o]));
  const badAmount = payments.filter((p) => p.amount !== p.orderIds.reduce((n, id) => n + orderById.get(String(id)).total, 0)).length;
  check('every payment amount equals the sum of its orders', badAmount === 0, `${badAmount} wrong`);
  check('order.paymentId points at the payment that lists it', paid.every((o) => payments.some((p) => String(p._id) === String(o.paymentId) && p.orderIds.some((id) => String(id) === String(o._id)))));
  check('idempotency keys of payments are unique', new Set(payments.map((p) => p.idempotencyKey)).size === payments.length);

  // 5. Sessions: one open per table, membership consistent, closed sessions have nothing outstanding.
  const open = sessions.filter((s) => s.isOpen);
  const openPerTable = new Map();
  for (const s of open) openPerTable.set(String(s.tableId), (openPerTable.get(String(s.tableId)) ?? 0) + 1);
  check('no table has two open sessions', [...openPerTable.values()].every((n) => n === 1), `${open.length} open sessions on ${openPerTable.size} tables`);
  const sessionOrders = new Map();
  for (const o of orders) sessionOrders.set(String(o.sessionId), [...(sessionOrders.get(String(o.sessionId)) ?? []), String(o._id)]);
  const mismatched = sessions.filter((s) => {
    const a = [...s.orderIds].map(String).sort().join();
    const b = [...(sessionOrders.get(String(s._id)) ?? [])].sort().join();
    return a !== b;
  }).length;
  check('every session lists exactly the orders that point at it', mismatched === 0, `${mismatched} of ${sessions.length} sessions differ`);
  const OPEN_STATUSES = ['placed', 'confirmed', 'preparing', 'ready', 'served'];
  const strandedInClosed = orders.filter((o) => OPEN_STATUSES.includes(o.status) && sessions.find((s) => String(s._id) === String(o.sessionId))?.isOpen === false).length;
  check('no unpaid order is stranded in a closed session', strandedInClosed === 0, `${strandedInClosed} stranded`);
  const badOrderTable = orders.filter((o) => !tables.some((t) => String(t._id) === String(o.tableId))).length;
  check('every order belongs to a real table', badOrderTable === 0);
  return { checks, orders: orders.length, payments: payments.length, sessions: sessions.length, paidOrders: paid.length };
}

// ---- report ----------------------------------------------------------------------------------------------------

function judge(row) {
  const reasons = [];
  if (row.serverErrors5xx) reasons.push(`${row.serverErrors5xx} x 5xx`);
  if (row.connectionErrors) reasons.push(`${row.connectionErrors} connection errors`);
  if (row.unexpected) reasons.push(`${row.unexpected} unexpected status/missing`);
  const gated = GATE_ALL || GATED_SCENARIOS.has(row.scenario);
  if (row.p95 > row.budgetMs) reasons.push(`p95 ${fmt(row.p95)} ms over the ${row.budgetMs} ms budget${gated ? '' : ' (informational: beyond pilot load)'}`);
  const fatal = reasons.filter((r) => !r.includes('informational'));
  return { reasons, fatal };
}

function printTable(rows) {
  const pad = (s, n) => String(s).padEnd(n);
  const lpad = (s, n) => String(s).padStart(n);
  const head = `${pad('scenario', 11)}${pad('group', 44)}${lpad('n', 6)}${lpad('req/s', 8)}${lpad('p50', 7)}${lpad('p95', 7)}${lpad('p99', 7)}${lpad('max', 7)}${lpad('budget', 8)}  statuses / verdict`;
  console.log(`\n${head}\n${'-'.repeat(head.length + 10)}`);
  for (const r of rows) {
    const { reasons, fatal } = judge(r);
    const st = Object.entries(r.statuses).map(([k, v]) => `${k}:${v}`).join(' ');
    console.log(`${pad(r.scenario, 11)}${pad(r.group, 44)}${lpad(r.n, 6)}${lpad(r.reqPerSec ? r.reqPerSec.toFixed(0) : '-', 8)}${lpad(fmt(r.p50), 7)}${lpad(fmt(r.p95), 7)}${lpad(fmt(r.p99), 7)}${lpad(fmt(r.max), 7)}${lpad(r.budgetMs, 8)}  ${st}  ${fatal.length ? `FAIL: ${fatal.join(', ')}` : reasons.length ? reasons.join(', ') : 'ok'}`);
  }
}

async function main() {
  if (process.argv.includes('--wait-idle')) await waitForIdle();
  const t0 = Date.now();
  const loadStart = os.loadavg()[0];
  console.log(`RestoQR performance check${QUICK ? ' (quick)' : ''}: node ${process.version}, ${os.cpus().length} x ${os.cpus()[0].model.trim()}, ${(os.totalmem() / 2 ** 30).toFixed(0)} GB RAM, load average at start ${loadStart.toFixed(1)}`);
  if (loadStart > os.cpus().length / 2) console.log('  WARNING: the machine is busy with other work, latencies below will be inflated; rerun when it is idle');

  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 90_000 }] });
  const uri = mongod.getUri();
  await mongoose.connect(uri);
  await Promise.all(Object.values(mongoose.models).map((m) => m.init())); // indexes exist before the first request
  await seedDemoRestaurant();
  // The free plan stops taking orders after 300 a month (D85: 409 PLAN_LIMIT), and this run places thousands: put the demo restaurant on a paid plan.
  await runUnscoped(() => mongoose.model('Restaurant').updateMany({}, { $set: { plan: 'qr_basic' } }));

  child = fork(path.join(here, 'server.mjs'), [], { execArgv: process.env.PERF_CPUPROF ? ['--cpu-prof', `--cpu-prof-dir=${process.env.PERF_CPUPROF}`] : [], env: { ...process.env, MONGODB_URI: uri }, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  const port = await new Promise((resolve, reject) => {
    child.once('message', (m) => resolve(m.port));
    child.once('exit', (c) => reject(new Error(`API process exited with ${c}`)));
  });
  base = `http://127.0.0.1:${port}`;
  console.log(`API on ${base} (child process), mongod ${process.env.MONGOMS_VERSION} in memory`);

  // Staff logins through the real endpoints.
  const login = async (email) => must(await api('POST', '/auth/login', { body: { email, password: DEMO_PASSWORD } }), 200, `login ${email}`).accessToken;
  const pin = async (p) => must(await api('POST', '/auth/pin-login', { body: { restaurantSlug: 'demo', pin: p } }), 200, 'pin login').accessToken;
  world.tokens = { owner: await login('owner@demo.test'), cashier: await login('cashier@demo.test'), waiter: await pin(DEMO_PINS.waiter), kitchen: await pin(DEMO_PINS.kitchen) };

  // 30 tables: the seed has 6.
  let list = must(await api('GET', '/tables', { token: world.tokens.owner }), 200, 'list tables').items;
  for (let n = list.length + 1; list.length < TABLES; n++) {
    must(await api('POST', '/tables', { token: world.tokens.owner, body: { label: String(n), capacity: 4 } }), 201, 'create table');
    list = must(await api('GET', '/tables', { token: world.tokens.owner }), 200, 'list tables').items;
  }
  world.tables = list.slice(0, TABLES).map((t) => ({ id: t.id, label: t.label, qrToken: t.qrToken }));
  await enterTables();

  // Some confirmed orders already on the kitchen board, as in a running service.
  for (let i = 0; i < WARM_ORDERS; i++) {
    const res = await api('POST', '/orders', { token: world.tokens.waiter, body: { clientOrderId: crypto.randomUUID(), tableId: world.tables[i % TABLES].id, items: randomLines() } });
    must(res, 201, 'warm-up order');
    created.waiter += 1;
  }
  txBefore = await transactionCounters();

  const rows = [];
  rows.push(...(await scenarioBaseline()));
  rows.push(...(await scenarioRealistic()));
  if (process.env.PERF_STOP === 'realistic') {
    printTable(rows);
    throw new Error('stopped after realistic (PERF_STOP)');
  }
  rows.push(...(await scenarioDuplicates()));
  rows.push(...(await scenarioLifecycle()));
  if (process.env.PERF_VERBOSE) printTable(rows);
  await checkStaleTokenRefused();
  if (process.env.PERF_STOP === 'lifecycle') throw new Error('stopped after lifecycle (PERF_STOP)');
  rows.push(...(await scenarioStress()));
  const tx = await transactionCounters();
  const txDelta = { started: tx.started - txBefore.started, committed: tx.committed - txBefore.committed, aborted: tx.aborted - txBefore.aborted };

  for (const r of rows) {
    const { fatal } = judge(r);
    for (const f of fatal) failures.push(`${r.scenario} / ${r.group}: ${f}`);
  }
  printTable(rows);
  for (const sc of ['baseline', 'realistic', 'duplicates', 'lifecycle', 'stress']) {
    const r = rows.find((x) => x.scenario === sc && x.serverCpuMsPerRequest !== undefined);
    if (r) console.log(`API process CPU, ${sc}: ${r.serverCpuMsPerRequest.toFixed(2)} ms per request (user+system, independent of other load on the machine)`);
  }
  console.log(`\nMongoDB transactions during the run: ${txDelta.started} started, ${txDelta.committed} committed, ${txDelta.aborted} aborted (aborted = write-conflict retries and designed rollbacks)`);

  const qrCreated = rows.filter((r) => r.group.startsWith('place order')).reduce((n, r) => n + (r.statuses[201] ?? 0), 0);
  const unanswered = ['realistic', 'duplicates', 'stress'].reduce((n, sc) => n + (rows.find((r) => r.scenario === sc && r.unanswered !== undefined)?.unanswered ?? 0), 0);
  const db = await verify(qrCreated, unanswered);

  const report = {
    finishedAt: new Date().toISOString(),
    quick: QUICK,
    durationSeconds: Math.round((Date.now() - t0) / 1000),
    machine: { loadAverageAtStart: Number(loadStart.toFixed(2)), loadAverageAtEnd: Number(os.loadavg()[0].toFixed(2)), node: process.version, platform: `${os.platform()} ${os.release()}`, cpu: os.cpus()[0].model.trim(), cores: os.cpus().length, ramGB: Math.round(os.totalmem() / 2 ** 30) },
    mongod: process.env.MONGOMS_VERSION,
    budgetsMs: BUDGET_MS,
    config: { tables: TABLES, realistic: REALISTIC, stress: STRESS, duplicates: DUP, warmOrders: WARM_ORDERS, gateAll: GATE_ALL },
    transactions: txDelta,
    scenarios: rows.map((r) => ({ ...r, verdict: judge(r).fatal.length ? 'fail' : 'ok' })),
    database: db,
    failures,
    passed: failures.length === 0,
  };
  fs.writeFileSync(path.join(here, 'last-run.json'), `${JSON.stringify(report, null, 2)}\n`);
  console.log(`\nWrote scripts/perf/last-run.json (${report.durationSeconds}s). ${failures.length ? `FAILED: ${failures.length} problem(s)` : 'PASSED'}`);
  if (failures.length) for (const f of failures) console.log(`  - ${f}`);
}

let code;
try {
  await main();
  code = failures.length ? 1 : 0;
} catch (err) {
  console.error(err);
  code = 1;
} finally {
  await cleanup();
}
process.exit(code);
