// The self-contained stack the Playwright suite runs against (started by playwright.config.js `webServer`).
//
//   in-memory MongoDB 7.0.14 replica set  ->  the backend's own seed (demo restaurant)  ->  the real API + sockets
//   ->  a PRODUCTION build of the web app (service worker included) served by `vite preview`, which proxies /api and
//       /socket.io to the API, so browser and API are one origin (the httpOnly refresh cookie is SameSite=Strict)
//   ->  a tiny localhost-only control channel for server-side tricks the browser cannot do (reset data, expire locks).
//
// Everything lives in this one process and dies with it. No local MongoDB, no Docker, no network. Ports default to fixed
// values so playwright.config.js can know them up front; override with E2E_WEB_PORT / E2E_API_PORT / E2E_CTRL_PORT.
// E2E_SKIP_BUILD=1 reuses frontend/.e2e-dist from an earlier run (only when you changed nothing in src/).
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const FE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BE = path.resolve(FE, '..', 'restoqr-backend');
const DIST = path.join(FE, '.e2e-dist');
const HOST = '127.0.0.1';
const num = (v, d) => (v ? Number(v) : d);
const WEB_PORT = num(process.env.E2E_WEB_PORT, 47173);
const API_PORT = num(process.env.E2E_API_PORT, 47100);
const CTRL_PORT = num(process.env.E2E_CTRL_PORT, 47199);

// Playwright may stop reading our output before we exit: a broken pipe must not crash the shutdown.
for (const stream of [process.stdout, process.stderr]) stream.on('error', () => {});
const log = (msg) => process.stderr.write(`[e2e-stack] ${msg}\n`);
const backend = (rel) => import(pathToFileURL(path.join(BE, rel)).href);

// --- 1. database ---------------------------------------------------------------------------------------------------
process.env.MONGOMS_VERSION ||= '7.0.14'; // newer mongod builds abort on macOS 12 (same pin as restoqr-backend/tests/setupEnv.js)
const { MongoMemoryReplSet } = createRequire(path.join(BE, 'package.json'))('mongodb-memory-server');
log('starting MongoDB 7.0.14 (in memory)');
const mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 90_000 }] });

// --- 2. API environment (must be set before the backend's config/env.js is imported) --------------------------------
Object.assign(process.env, {
  NODE_ENV: 'development', // never production: rate limits can only be switched off outside it
  RATE_LIMIT_OFF: '1',
  PORT: String(API_PORT),
  MONGODB_URI: mongod.getUri(),
  CLIENT_ORIGINS: `http://${HOST}:${WEB_PORT},http://localhost:${WEB_PORT}`,
  JWT_ACCESS_SECRET: 'e2e-access-secret-e2e-access-secret-0123456789',
  JWT_REFRESH_SECRET: 'e2e-refresh-secret-e2e-refresh-secret-012345678',
  JWT_TABLE_SECRET: 'e2e-table-secret-e2e-table-secret-0123456789ab',
  TOTP_ENCRYPTION_KEY: '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff',
  BCRYPT_COST: '4',
  ACCOUNT_CACHE_TTL_MS: '0', // the control channel rewrites data directly: never serve a stale account check
  JOBS_ENABLED: 'false', // the idle-session sweeper must not touch a test's data
  LOG_LEVEL: process.env.E2E_LOG_LEVEL || 'warn',
});
for (const k of ['SENTRY_DSN', 'SUPERADMIN_2FA_REQUIRED', 'CLOUDINARY_CLOUD_NAME']) delete process.env[k];

const { default: mongoose } = await backend('src/config/mongoose.js');
const { connectDb, disconnectDb } = await backend('src/config/db.js');
const { createApp } = await backend('src/app.js');
const { initSockets } = await backend('src/sockets/index.js');
const { seedDemoRestaurant } = await backend('src/scripts/seedData.js');
const { runUnscoped } = await backend('src/utils/tenantContext.js');
const { ApprovalAttempt } = await backend('src/models/ApprovalAttempt.js');
const { Table } = await backend('src/models/Table.js');
const { Restaurant } = await backend('src/models/Restaurant.js');

await connectDb(mongod.getUri());
await Promise.all(Object.values(mongoose.models).map((m) => m.init()));

/** Empty every collection (indexes stay) and plant the demo restaurant again: the state every spec starts from. */
async function reset() {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  await seedDemoRestaurant();
}
await reset();

// --- 3. API --------------------------------------------------------------------------------------------------------
const api = http.createServer(createApp());
initSockets(api);
await new Promise((resolve, reject) => api.once('error', reject).listen(API_PORT, HOST, resolve));
log(`API on http://${HOST}:${API_PORT}`);

// --- 4. web app: production build + preview -------------------------------------------------------------------------
const { build, preview, createLogger } = await import('vite');
// A browser context that closes mid-connection resets its websocket; the preview proxy reports that as an error. It is noise here.
const logger = createLogger('warn');
const logError = logger.error;
logger.error = (msg, opts) => (/ws proxy|ECONNRESET/.test(String(msg)) ? undefined : logError(msg, opts));
if (process.env.E2E_SKIP_BUILD === '1' && fs.existsSync(path.join(DIST, 'index.html'))) {
  log('reusing the existing build (E2E_SKIP_BUILD=1)');
} else {
  log('building the web app (production, with service worker)');
  await build({ root: FE, customLogger: logger, build: { outDir: DIST, emptyOutDir: true } });
}
const web = await preview({
  root: FE,
  customLogger: logger,
  build: { outDir: DIST },
  preview: {
    host: HOST,
    port: WEB_PORT,
    strictPort: true,
    proxy: {
      '/api': { target: `http://${HOST}:${API_PORT}`, changeOrigin: false },
      '/socket.io': { target: `http://${HOST}:${API_PORT}`, ws: true, changeOrigin: false },
    },
  },
});
log(`web on http://${HOST}:${WEB_PORT}`);

// --- 5. control channel (localhost only) ----------------------------------------------------------------------------
const routes = {
  'GET /health': async () => ({ ok: true }),
  // Wipe everything and re-seed the demo restaurant.
  'POST /reset': async () => {
    await reset();
    return { ok: true };
  },
  // The customer link of a table, as printed on its QR sticker: /r/<slug>/t/<qrToken>.
  'GET /table-link': async (url) => {
    const label = url.searchParams.get('label') ?? '1';
    return runUnscoped(async () => {
      const restaurant = await Restaurant.findOne({ slug: 'demo' });
      const table = await Table.findOne({ restaurantId: restaurant._id, label });
      if (!table) throw Object.assign(new Error(`no table "${label}"`), { status: 404 });
      return { path: `/r/${restaurant.slug}/t/${table.qrToken}` };
    });
  },
  // "Five minutes later": every wrong-PIN lock (per requester + approver pair) is moved into the past.
  'POST /approval-locks/expire': async () => {
    const past = new Date(Date.now() - 1000);
    const res = await runUnscoped(() => ApprovalAttempt.updateMany({ lockedUntil: { $ne: null } }, { $set: { lockedUntil: past } }, { unscoped: true }));
    return { expired: res.modifiedCount };
  },
};

const control = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}`);
  const handler = routes[`${req.method} ${url.pathname}`];
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (!handler) return send(404, { error: 'unknown control route' });
  try {
    send(200, await handler(url));
  } catch (err) {
    send(err.status ?? 500, { error: err.message });
  }
});
await new Promise((resolve, reject) => control.once('error', reject).listen(CTRL_PORT, HOST, resolve));

// One machine-readable line, so a human (or another script) can see where everything is.
process.stdout.write(`${JSON.stringify({ web: WEB_PORT, api: API_PORT, control: CTRL_PORT })}\n`);

// --- 6. shutdown ---------------------------------------------------------------------------------------------------
let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  const quiet = (p) => Promise.resolve(p).catch(() => {});
  await quiet(new Promise((r) => control.close(r)));
  await quiet(web.close?.());
  api.closeAllConnections?.();
  await quiet(new Promise((r) => api.close(r)));
  await quiet(disconnectDb());
  await quiet(mongod.stop());
  process.exit(code);
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => stop(0));
process.on('uncaughtException', (err) => {
  log(`fatal: ${err.stack}`);
  stop(1);
});
process.on('unhandledRejection', (err) => log(`unhandled rejection: ${err?.stack ?? err}`));
