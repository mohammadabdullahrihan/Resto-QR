// `npm run dev` from the repo root: the database + API + web app in one terminal. Two modes:
//   - REAL (default when restoqr-backend/.env holds a hosted MONGODB_URI, i.e. Atlas): the API connects to THAT database. Nothing is seeded
//     and no local MongoDB is started. Whatever you do on localhost is real data. `DEV_DB=local npm run dev` switches to the other mode.
//   - LOCAL (no hosted URI in .env, or DEV_DB=local): a throw-away MongoDB on this machine (replica set, no Docker) with demo data.
// Zero dependencies on purpose (a runner library would be a new locked-stack dependency, docs/04 §1).
//
//   - installs node_modules in either app if missing, creates restoqr-backend/.env on first run
//   - picks FREE ports (API from 5000, web from 5173) so another project on this machine never gets proxied to
//   - seeds the demo restaurant (idempotent) and prints the logins and a ready-to-open customer QR link
//   - Ctrl+C stops everything it started (never a process it did not start); the database keeps its data
//
// Overrides: DEV_DB=local, API_PORT, WEB_PORT, DEV_DB_PORT (default 27017), NO_SEED=1 (no data at all), NO_SAMPLE=1 (only the small demo), LOG_LEVEL=info (log every API request).
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BE = path.join(ROOT, 'restoqr-backend');
const FE = path.join(ROOT, 'restoqr-frontend');
const DB_PORT = Number(process.env.DEV_DB_PORT || 27017);

const C = { dim: '\x1b[2m', bold: '\x1b[1m', red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', blue: '\x1b[34m', magenta: '\x1b[35m', cyan: '\x1b[36m', off: '\x1b[0m' };
const say = (msg = '') => console.log(msg);
const fail = (msg) => {
  console.error(`\n${C.red}${msg}${C.off}\n`);
  process.exit(1);
};

if (Number(process.versions.node.split('.')[0]) < 20) fail(`Node 20 or newer is needed (this is ${process.version}).`);

// ---------- helpers ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** True when something accepts connections on the port, on IPv4 or IPv6 (Vite likes to bind only ::1). */
function inUse(port) {
  const probe = (host) =>
    new Promise((resolve) => {
      const s = net.connect({ port, host });
      s.setTimeout(400);
      s.once('connect', () => (s.destroy(), resolve(true)));
      s.once('timeout', () => (s.destroy(), resolve(false)));
      s.once('error', () => resolve(false));
    });
  return Promise.all([probe('127.0.0.1'), probe('::1')]).then(([a, b]) => a || b);
}
async function freePort(from) {
  for (let p = from; p < from + 50; p++) if (!(await inUse(p))) return p;
  return fail(`No free port found from ${from} to ${from + 49}.`);
}
async function waitFor(check, label, ms = 120_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check().catch(() => false)) return;
    await sleep(500);
  }
  fail(`Timed out waiting for ${label}.`);
}

function readEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2'); // KEY="value" and KEY='value' mean value
  }
  return out;
}

// ---------- first-run setup ----------
const envFile = path.join(BE, '.env');
if (!fs.existsSync(envFile)) {
  const secret = () => crypto.randomBytes(48).toString('hex');
  let text = fs.readFileSync(path.join(BE, '.env.example'), 'utf8');
  for (const k of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'JWT_TABLE_SECRET']) text = text.replace(new RegExp(`^${k}=.*$`, 'm'), `${k}=${secret()}`);
  fs.writeFileSync(envFile, text, { mode: 0o600 });
  say(`${C.yellow}Created restoqr-backend/.env with fresh random secrets (it is git-ignored).${C.off}`);
}
const beEnv = readEnv(envFile);
if (beEnv.NODE_ENV === 'production' || process.env.NODE_ENV === 'production') fail('NODE_ENV is production. This command is for local development only.');
// The seeds create accounts with known passwords, so they only ever touch a database on this machine. If .env holds the address of a hosted
// database (Atlas) the stack runs in REAL mode instead: it connects to that database and seeds NOTHING.
const localUri = `mongodb://127.0.0.1:${DB_PORT}/restoqr?replicaSet=rs0`;
const envUri = process.env.MONGODB_URI || beEnv.MONGODB_URI || '';
const isLocalUri = (u) => /^mongodb:\/\/(?:[^@/]*@)?(?:127\.0\.0\.1|localhost|\[::1\])[:/]/.test(u);
const REAL = Boolean(envUri) && !isLocalUri(envUri) && process.env.DEV_DB !== 'local';
// A hosted address without a database name silently lands in the database called "test", where the real API never looks.
if (REAL && !/^mongodb(?:\+srv)?:\/\/[^/]+\/[^/?]+/.test(envUri)) fail('MONGODB_URI in restoqr-backend/.env has no database name (it must end in /restoqr). Without it the data would go to a database called "test".');
const mongoUri = REAL ? envUri : localUri;
if (REAL) say(`${C.yellow}${C.bold}REAL database mode:${C.off}${C.yellow} the API will use the database in restoqr-backend/.env. Nothing is seeded. (DEV_DB=local npm run dev uses a throw-away local database instead.)${C.off}`);
else if (envUri && !isLocalUri(envUri)) say(`${C.yellow}DEV_DB=local: restoqr-backend/.env points at a hosted database, ignored here.${C.off}`);

for (const [name, dir] of [['backend', BE], ['frontend', FE]]) {
  if (fs.existsSync(path.join(dir, 'node_modules'))) continue;
  say(`${C.yellow}Installing ${name} dependencies (first run only)…${C.off}`);
  if (spawnSync('npm', ['install'], { cwd: dir, stdio: 'inherit' }).status !== 0) fail(`npm install failed in ${name}.`);
}

// ---------- ports ----------
const API_PORT = Number(process.env.API_PORT) || (await freePort(5000));
const WEB_PORT = Number(process.env.WEB_PORT) || (await freePort(5173));
if (API_PORT !== 5000) say(`${C.dim}Port 5000 is busy (another program): the API will use ${API_PORT}.${C.off}`);
if (WEB_PORT !== 5173) say(`${C.dim}Port 5173 is busy (another program): the web app will use ${WEB_PORT}.${C.off}`);

// ---------- process plumbing ----------
const children = [];
let stopping = false;
function run(tag, color, cmd, args, { cwd, env = {} }) {
  const child = spawn(cmd, args, { cwd, env: { ...process.env, FORCE_COLOR: '1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = `${color}${tag.padEnd(4)}${C.off} `;
  const pipe = (stream, out) => {
    let buf = '';
    stream.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const l of lines) if (l.trim()) out.write(`${prefix}${l}\n`);
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code, signal) => {
    if (stopping) return;
    say(`${prefix}${C.red}stopped (${signal ?? `exit ${code}`}).${C.off}`);
    shutdown(code || 1);
  });
  children.push(child);
  return child;
}

async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  say(`\n${C.dim}Stopping…${C.off}`);
  for (const c of children) c.kill('SIGINT'); // the database script closes mongod cleanly on SIGINT
  const end = Date.now() + 10_000;
  while (children.some((c) => c.exitCode === null && c.signalCode === null) && Date.now() < end) await sleep(150);
  for (const c of children) if (c.exitCode === null && c.signalCode === null) c.kill('SIGKILL');
  process.exit(code);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

// ---------- 1. database ----------
if (REAL) {
  say(`${C.dim}Using the real database: no local MongoDB is started.${C.off}`);
} else if (await inUse(DB_PORT)) {
  say(`${C.dim}A MongoDB is already running on port ${DB_PORT}: using it.${C.off}`);
} else {
  say('Starting the local database (first run downloads MongoDB 7.0, about 100 MB)…');
  run('db', C.magenta, 'npm', ['run', 'db:dev'], { cwd: BE, env: { DEV_DB_PORT: String(DB_PORT) } });
  await waitFor(() => inUse(DB_PORT), 'the database', 300_000);
  await sleep(1500); // the replica set elects its primary a moment after the port opens
}

// ---------- 2. demo data ----------
const apiEnv = {
  MONGODB_URI: mongoUri,
  PORT: String(API_PORT),
  CLIENT_ORIGINS: `http://localhost:${WEB_PORT},http://127.0.0.1:${WEB_PORT}`,
  DEV_SKIP_2FA: 'true', // local runs never ask for the authenticator code (the hosted API's TOTP key is not on this machine); the API ignores it outside NODE_ENV=development
  LOG_LEVEL: process.env.LOG_LEVEL || 'warn', // one terminal shows three programs: keep the API to warnings and errors (LOG_LEVEL=info for every request)
};
const superEmail = beEnv.SEED_SUPERADMIN_EMAIL || 'super@restoqr.test';
const superFromEnv = Boolean(beEnv.SEED_SUPERADMIN_EMAIL && beEnv.SEED_SUPERADMIN_PASSWORD);
if (!superFromEnv && !REAL) Object.assign(apiEnv, { SEED_SUPERADMIN_EMAIL: superEmail, SEED_SUPERADMIN_PASSWORD: 'dev-super-password-1' });
if (!process.env.NO_SEED && !REAL) {
  say('Preparing demo data…');
  const seed = spawnSync('npm', ['run', 'seed'], { cwd: BE, env: { ...process.env, ...apiEnv }, encoding: 'utf8' });
  if (seed.status !== 0) fail(`Seeding failed:\n${seed.stdout}\n${seed.stderr}`);
  if (!process.env.NO_SAMPLE) {
    say('Preparing the sample restaurant (first run only: it replays ten days of orders, about a minute)…');
    const sample = spawnSync('npm', ['run', 'seed:sample'], { cwd: BE, env: { ...process.env, ...apiEnv }, encoding: 'utf8' });
    if (sample.status !== 0) say(`${C.yellow}The sample restaurant could not be created (the demo restaurant still works):${C.off}\n${sample.stdout}\n${sample.stderr}`);
  }
}

// ---------- 3. API and web ----------
run('api', C.cyan, 'npm', ['run', 'dev'], { cwd: BE, env: apiEnv });
const health = () => fetch(`http://127.0.0.1:${API_PORT}/api/v1/health`).then((r) => r.ok);
await waitFor(health, 'the API');
run('web', C.blue, 'npm', ['run', 'dev', '--', '--port', String(WEB_PORT), '--strictPort'], { cwd: FE, env: { VITE_DEV_API_TARGET: `http://127.0.0.1:${API_PORT}` } });
await waitFor(() => fetch(`http://localhost:${WEB_PORT}/`).then((r) => r.ok), 'the web app', 60_000);

// ---------- 4. customer QR links to test with ----------
const qrFor = async (email, password, slug, label) => {
  try {
    const post = await fetch(`http://127.0.0.1:${API_PORT}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
    const { accessToken } = await post.json();
    const tables = await (await fetch(`http://127.0.0.1:${API_PORT}/api/v1/tables`, { headers: { authorization: `Bearer ${accessToken}` } })).json();
    const t = tables.items?.find((x) => x.label === label) ?? tables.items?.[0];
    return t ? `http://localhost:${WEB_PORT}/r/${slug}/t/${t.qrToken}` : null;
  } catch {
    return null; // the restaurant may have been changed or removed: the banner just leaves the link out
  }
};
// Only the throw-away local database has the known demo logins; the real one never does.
const sampleQr = REAL ? null : await qrFor('owner@padmapar.test', 'Padmapar#2026', 'padmapar', '1');
const sampleQr2 = REAL ? null : await qrFor('owner@padmapar.test', 'Padmapar#2026', 'padmapar', '2');
const qrLink = REAL ? null : await qrFor('owner@demo.test', 'demo-password-123', 'demo', '1');

const url = `http://localhost:${WEB_PORT}`;
if (REAL) {
  say(`
${C.green}${C.bold}RestoQR is running on the REAL database.${C.off}  ${C.dim}(Ctrl+C stops everything)${C.off}

  ${C.bold}Website${C.off}        ${url}/
  ${C.bold}Login${C.off}          ${url}/login
  ${C.bold}API${C.off}            http://localhost:${API_PORT}/api/v1/health

  ${C.yellow}${C.bold}Careful:${C.off} everything you do here (orders, menu edits, staff, refunds) is written to the real database and is live on the production site too.
  ${C.bold}Super admin${C.off}   ${superEmail} · the password in restoqr-backend/.env
  Other restaurants sign in with their own accounts (no demo logins exist on the real database).
  ${C.dim}For a throw-away database with demo data: DEV_DB=local npm run dev${C.off}
`);
} else {
const url = `http://localhost:${WEB_PORT}`;
say(`
${C.green}${C.bold}RestoQR is running.${C.off}  ${C.dim}(Ctrl+C stops everything)${C.off}

  ${C.bold}Website${C.off}        ${url}/
  ${C.bold}Login${C.off}          ${url}/login
  ${C.bold}API${C.off}            http://localhost:${API_PORT}/api/v1/health
${sampleQr ? `
${C.bold}Sample restaurant: Padmapar${C.off}  ${C.dim}(invented data: 37 dishes, 12 tables, ten days of orders, eight orders live right now)${C.off}
  ${C.bold}Customer QR${C.off}    ${sampleQr}   ${C.dim}(table 1, no login)${C.off}
                 ${sampleQr2 ?? ''}   ${C.dim}(table 2)${C.off}
  Owner / manager / cashier   owner@padmapar.test · manager@padmapar.test · cashier@padmapar.test  (password Padmapar#2026)
  Waiter, PIN login           restaurant code padmapar · PIN 4821 (Karim) · 5937 (Nazma) · 6074 (Zahid)
  Kitchen, PIN login          restaurant code padmapar · PIN 7316 (Yusuf) · 8152 (Milon)
  Refund approval PINs        manager 5566 · owner 7788 (approvals only, not for login)
` : ''}
${C.bold}Small demo restaurant${C.off}  ${C.dim}(the one the automated tests use)${C.off}
${qrLink ? `  ${C.bold}Customer QR${C.off}    ${qrLink}   ${C.dim}(table 1, no login)${C.off}\n` : ''}  Owner / manager / cashier   owner@demo.test · manager@demo.test · cashier@demo.test  (password demo-password-123)
  Waiter, PIN login           restaurant code demo · PIN 1111
  Kitchen, PIN login          restaurant code demo · PIN 2222
  Refund approval PINs        manager 3333 · owner 4444 (approvals only, not for login)

  ${C.bold}Super admin${C.off}   ${superEmail} · ${superFromEnv ? 'the password in restoqr-backend/.env' : 'dev-super-password-1'}

  ${C.dim}Open the customer link on one phone/tab, the waiter, kitchen and cashier in others, and watch an order travel.${C.off}
`);
}
