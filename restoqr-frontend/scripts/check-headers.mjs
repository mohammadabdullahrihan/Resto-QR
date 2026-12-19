// Staging/production check of the security headers actually served (04 §5.7, P4-05).
//   node scripts/check-headers.mjs https://app.example.com https://api.example.com
// Exit code 1 when anything is missing. Needs network access to the hosts; it only reads response headers.
const [app, api] = process.argv.slice(2);
if (!app) {
  console.error('usage: node scripts/check-headers.mjs <spa origin> [api origin]');
  process.exit(1);
}
const problems = [];
const need = (where, headers, name, test, hint) => {
  const v = headers.get(name);
  if (!v || (test && !test(v))) problems.push(`${where}: ${name} ${v ? `is "${v}"` : 'missing'} (${hint})`);
};

const spa = await fetch(app, { redirect: 'manual' });
need('SPA', spa.headers, 'content-security-policy', (v) => v.includes("frame-ancestors 'none'") && v.includes("script-src 'self'") && !v.includes("'unsafe-inline'") && !v.includes("'unsafe-eval'"), "needs frame-ancestors 'none', script-src 'self', no unsafe-*");
need('SPA', spa.headers, 'x-frame-options', (v) => /deny/i.test(v), 'DENY');
need('SPA', spa.headers, 'x-content-type-options', (v) => /nosniff/i.test(v), 'nosniff');
need('SPA', spa.headers, 'referrer-policy', (v) => /no-referrer|same-origin/.test(v), 'customer URLs carry the QR token');
need('SPA', spa.headers, 'strict-transport-security', null, 'HTTPS only');

if (api) {
  const res = await fetch(`${api}/health`);
  need('API', res.headers, 'x-content-type-options', (v) => /nosniff/i.test(v), 'helmet default');
  need('API', res.headers, 'strict-transport-security', null, 'helmet default behind HTTPS');
  if (res.headers.get('x-powered-by')) problems.push('API: X-Powered-By is exposed (helmet should remove it)');
  const cors = await fetch(`${api}/health`, { headers: { Origin: 'https://evil.example' } });
  if (cors.headers.get('access-control-allow-origin')) problems.push('API: CORS allows an arbitrary origin (must be a whitelist)');
}

if (problems.length) {
  console.error(problems.map((p) => `FAIL ${p}`).join('\n'));
  process.exit(1);
}
console.log('security headers OK');
