// `npm run check:bundle` (after `npm run build`): the customer's first load must stay small (04 §8.2).
// Sums the gzip size of everything index.html loads up front (entry script + modulepreload chunks +
// stylesheet) and fails above the budget; also fails if staff-only libraries leak into that set.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const BUDGET_KB = Number(process.env.CUSTOMER_BUDGET_KB ?? 150);
const STAFF_ONLY = [/socket\.io/i, /\bDexie\b/, /indexedDB\.open/];

// A customer's first screen also loads the customer route chunk (CustomerMenu-*.js and its own splits).
const CUSTOMER_CHUNK = /^(Customer|customer)[\w-]*\.js$/;

const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
const urls = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
if (!urls.length) {
  console.error('no assets found in dist/index.html: run `npm run build` first');
  process.exit(1);
}

const customerChunks = fs.readdirSync(path.join(DIST, 'assets')).filter((f) => CUSTOMER_CHUNK.test(f)).map((f) => `/assets/${f}`);
let total = 0;
const leaks = [];
for (const u of [...new Set([...urls, ...customerChunks])]) {
  const buf = fs.readFileSync(path.join(DIST, u));
  const gz = zlib.gzipSync(buf).length;
  total += gz;
  console.log(`${(gz / 1024).toFixed(1).padStart(7)} kB gzip  ${u}`);
  if (u.endsWith('.js')) for (const re of STAFF_ONLY) if (re.test(buf.toString('utf8'))) leaks.push(`${u} contains ${re}`);
}
console.log(`${(total / 1024).toFixed(1).padStart(7)} kB gzip  TOTAL first load (budget ${BUDGET_KB} kB)`);

const lazy = fs.readdirSync(path.join(DIST, 'assets')).filter((f) => f.endsWith('.js') && !urls.some((u) => u.endsWith(f)));
console.log(`${lazy.length} lazy chunks (staff, admin, customer, … load on demand)`);

if (leaks.length) {
  console.error(`FAIL: staff-only code in the customer's first load:\n  ${leaks.join('\n  ')}`);
  process.exit(1);
}
if (total / 1024 > BUDGET_KB) {
  console.error(`FAIL: first load is ${(total / 1024).toFixed(1)} kB gzip, budget is ${BUDGET_KB} kB`);
  process.exit(1);
}
console.log('bundle budget OK');
