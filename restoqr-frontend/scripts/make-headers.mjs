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
  // Google profile photos (the signed-in owner's avatar) come from googleusercontent.com.
  "img-src 'self' data: https://res.cloudinary.com https://*.googleusercontent.com",
  // identitytoolkit / securetoken: the Firebase sign-in call behind the Google popup.
  `connect-src 'self' ${origin} ${ws} https://*.sentry.io https://api.cloudinary.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com`,
  "font-src 'self'",
  "style-src 'self'",
  // apis.google.com: the Firebase popup helper. challenges.cloudflare.com: the Turnstile script (login and sign-up screens only).
  "script-src 'self' https://apis.google.com https://challenges.cloudflare.com",
  // The Firebase auth iframe lives on the project's own firebaseapp.com / web.app domain; Turnstile draws in an iframe.
  "frame-src https://challenges.cloudflare.com https://*.firebaseapp.com https://*.web.app",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

const security = [
  `  Content-Security-Policy: ${csp}`,
  '  X-Frame-Options: DENY',
  '  X-Content-Type-Options: nosniff',
  '  Referrer-Policy: no-referrer', // customer URLs carry the table QR token
  // camera=(self): the guest scan page /r/scan (D99) reads the table QR with the phone camera; no other origin may use it.
  '  Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=()',
  '  Strict-Transport-Security: max-age=31536000; includeSubDomains',
];
const body = [
  '/*',
  ...security,
  '',
  '/assets/*',
  '  Cache-Control: public, max-age=31536000, immutable',
  '',
  // Private areas: robots.txt stops crawlers reading them, this stops a leaked link from being listed in search results.
  ...['/admin/*', '/staff/*', '/super/*', '/r/*', '/login', '/2fa', '/change-password', '/offline'].flatMap((p) => [p, '  X-Robots-Tag: noindex, nofollow', '']),
  // Netlify would serve .webmanifest as application/octet-stream; browsers expect the manifest type (D99).
  '/guest.webmanifest',
  '  Content-Type: application/manifest+json',
  '',
  '/manifest.webmanifest',
  '  Content-Type: application/manifest+json',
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
