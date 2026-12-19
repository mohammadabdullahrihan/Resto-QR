// Writes dist/_headers (Cloudflare Pages / Netlify format) with the SPA host's security headers (04 §5.7).
//   API_ORIGIN=https://api.example.com npm run build:headers      (run after `npm run build`)
// The API origin is the only deployment-specific part, so it comes from the environment, never from a guess.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const origin = process.env.API_ORIGIN;
if (!origin || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin)) {
  console.error('API_ORIGIN must be the API origin, e.g. https://api.example.com (https, no path)');
  process.exit(1);
}
const ws = origin.replace(/^https:/, 'wss:');
const csp = [
  "default-src 'self'",
  "img-src 'self' data: https://res.cloudinary.com",
  `connect-src 'self' ${origin} ${ws} https://*.sentry.io https://api.cloudinary.com`,
  "font-src 'self'",
  "style-src 'self'",
  "script-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const security = [
  `  Content-Security-Policy: ${csp}`,
  '  X-Frame-Options: DENY',
  '  X-Content-Type-Options: nosniff',
  '  Referrer-Policy: no-referrer', // customer URLs carry the table QR token
  '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()',
  '  Strict-Transport-Security: max-age=31536000; includeSubDomains',
];
const body = [
  '/*',
  ...security,
  '',
  '/assets/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  '/sw.js',
  '  Cache-Control: no-cache',
  '',
  '/index.html',
  '  Cache-Control: no-cache',
  '',
].join('\n');

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!fs.existsSync(dist)) {
  console.error('dist/ not found: run `npm run build` first');
  process.exit(1);
}
fs.writeFileSync(path.join(dist, '_headers'), body);
console.log(`wrote dist/_headers (API ${origin})`);
