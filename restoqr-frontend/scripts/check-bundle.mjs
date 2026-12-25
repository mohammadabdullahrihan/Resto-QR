// `npm run check:bundle` (after `npm run build`): the customer's first load must stay small (04 §8.2).
// Sums the gzip size of everything index.html loads up front (entry script + modulepreload chunks +
// stylesheet) and fails above the budget; also fails if staff-only libraries leak into that set.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const BUDGET_KB = Number(process.env.CUSTOMER_BUDGET_KB ?? 150);
// framer-motion is for the public, staff, admin and super screens only (D40): the customer's first load keeps to CSS motion. Its bundle always
// carries these two internal names, which minifying does not change.
const STAFF_ONLY = [/socket\.io/i, /\bDexie\b/, /indexedDB\.open/, /data-framer-appear-id|MotionGlobalConfig/];

// A customer's first screen = index.html's entry + everything the customer route chunks import
// STATICALLY (dynamic import() is deferred: socket.io for live tracking, the item sheet, … load later and
// are not counted). Customer route chunks are the files named Customer*.js (keep that naming).
const CUSTOMER_CHUNK = /^Customer[\w-]*\.js$/;
// Strings are fetched for the ACTIVE language only (src/i18n/index.js): count the heavier language's shared files
// plus the customer area, i.e. the worst case a customer can have.
const LOCALE_AREAS = ['common', 'errors', 'shell', 'customer'];
const assetsDir = path.join(DIST, 'assets');
const staticImports = (file) => {
  const code = fs.readFileSync(path.join(assetsDir, file), 'utf8');
  return [...code.matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)].map((m) => m[1]);
};
function closure(starts) {
  const seen = new Set();
  const queue = [...starts];
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f) || !fs.existsSync(path.join(assetsDir, f))) continue;
    seen.add(f);
    queue.push(...staticImports(f));
  }
  return seen;
}

const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
const urls = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
if (!urls.length) {
  console.error('no assets found in dist/index.html: run `npm run build` first');
  process.exit(1);
}
const entryJs = urls.filter((u) => u.endsWith('.js')).map((u) => path.basename(u));
const customerRoots = fs.readdirSync(assetsDir).filter((f) => CUSTOMER_CHUNK.test(f));
const jsFiles = closure([...entryJs, ...customerRoots]);
const localeSets = ['bn', 'en'].map((lng) => LOCALE_AREAS.map((a) => fs.readdirSync(assetsDir).find((f) => f.startsWith(`locale-${lng}-${a}-`))).filter(Boolean));
const gz = (f) => zlib.gzipSync(fs.readFileSync(path.join(assetsDir, f))).length;
const worstLocales = localeSets.sort((a, b) => b.reduce((n, f) => n + gz(f), 0) - a.reduce((n, f) => n + gz(f), 0))[0];
worstLocales.forEach((f) => jsFiles.add(f));
const all = [...new Set([...urls.filter((u) => u.endsWith('.css')), ...[...jsFiles].map((f) => `/assets/${f}`)])];

let total = 0;
let cssTotal = 0;
const leaks = [];
for (const u of all) {
  const buf = fs.readFileSync(path.join(DIST, u));
  const size = zlib.gzipSync(buf).length;
  if (u.endsWith('.css')) cssTotal += size;
  else total += size; // the budget (docs/04 §9) is for route JS; CSS is reported next to it
  console.log(`${(size / 1024).toFixed(1).padStart(7)} kB gzip  ${u}`);
  if (u.endsWith('.js')) for (const re of STAFF_ONLY) if (re.test(buf.toString('utf8'))) leaks.push(`${u} contains ${re}`);
}
console.log(`${(cssTotal / 1024).toFixed(1).padStart(7)} kB gzip  CSS (not part of the JS budget)`);
console.log(`${(total / 1024).toFixed(1).padStart(7)} kB gzip  TOTAL customer first-load JS (budget ${BUDGET_KB} kB)`);

const lazy = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js') && !jsFiles.has(f));
console.log(`${lazy.length} lazy chunks (staff, admin, live tracking, … load on demand)`);

if (leaks.length) {
  console.error(`FAIL: staff-only code in the customer's first load:\n  ${leaks.join('\n  ')}`);
  process.exit(1);
}
if (total / 1024 > BUDGET_KB) {
  console.error(`FAIL: first load is ${(total / 1024).toFixed(1)} kB gzip, budget is ${BUDGET_KB} kB`);
  process.exit(1);
}
console.log('bundle budget OK');
