import fs from 'node:fs';
import process from 'node:process';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PRIVATE_PATHS, PUBLIC_PATHS, robotsTxt, sitemapXml, usableOrigin } from '../scripts/sitemap-lib.mjs';

// docs/02 §4.0: sitemap.xml and robots.txt are generated at build from VITE_PUBLIC_APP_URL, and a localhost address or a placeholder domain is
// never written into them.
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('usableOrigin', () => {
  test.each([
    ['https://app.restoqr.xyz', 'https://app.restoqr.xyz'],
    ['https://app.restoqr.xyz/', 'https://app.restoqr.xyz'],
    ['  https://resto.netlify.app/some/path?x=1#y ', 'https://resto.netlify.app'],
    ['http://restoqr.xyz:8080', 'http://restoqr.xyz:8080'],
  ])('%j is used as %s', (value, origin) => expect(usableOrigin(value)).toBe(origin));

  test.each([
    [''], [undefined], [null], ['   '],
    ['http://localhost:5173'], ['https://localhost'], ['http://127.0.0.1:5173'], ['http://[::1]:5173'], ['https://myapp.local'], ['https://192.168.1.20'], ['http://10.0.0.5'], ['http://172.20.1.1'],
    ['https://YOUR-DOMAIN.com'], ['https://app.your-domain.com'], ['https://yourdomain.com'], ['https://app.example.com'], ['https://<your site>'],
    ['not a url'], ['ftp://files.restoqr.xyz'], ['javascript:alert(1)'], ['https://intranet'],
  ])('%j is refused', (value) => expect(usableOrigin(value)).toBeNull());
});

describe('the files', () => {
  test('the sitemap lists the eight public pages once each and nothing else', () => {
    const xml = sitemapXml('https://app.restoqr.xyz');
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual(['/', '/features', '/how-it-works', '/pricing', '/about', '/contact', '/privacy', '/terms', '/guest-privacy', '/guest-terms'].map((p) => `https://app.restoqr.xyz${p}`));
    expect(xml).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
    expect(xml).not.toMatch(/localhost|YOUR-DOMAIN/i);
  });

  test('the public paths are exactly the pages the router serves', () => {
    const routes = fs.readFileSync(path.join(ROOT, 'src/features/marketing/routes.jsx'), 'utf8');
    const served = ['/', ...[...routes.matchAll(/path: '([^']+)'/g)].map((m) => `/${m[1]}`)];
    expect(served).toEqual(PUBLIC_PATHS);
  });

  test('robots.txt lets crawlers read the site, keeps them out of the app areas, and points at the sitemap', () => {
    const txt = robotsTxt('https://app.restoqr.xyz');
    expect(txt).toMatch(/^User-agent: \*\nAllow: \/\n/);
    for (const p of PRIVATE_PATHS) expect(txt).toContain(`Disallow: ${p}\n`);
    for (const p of ['/admin', '/staff', '/super', '/login', '/r/']) expect(PRIVATE_PATHS).toContain(p);
    expect(txt).toMatch(/Sitemap: https:\/\/app\.restoqr\.xyz\/sitemap\.xml\n$/);
  });

  test('without a usable origin robots.txt has no Sitemap line (and so no placeholder)', () => {
    expect(robotsTxt(null)).not.toMatch(/Sitemap/);
  });
});

describe('scripts/make-sitemap.mjs', () => {
  // Run the real script against a scratch copy of the project layout: it reads <root>/dist and the .env files next to the scripts folder.
  function run(env) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sitemap-'));
    fs.mkdirSync(path.join(dir, 'scripts'));
    fs.mkdirSync(path.join(dir, 'dist'));
    for (const f of ['make-sitemap.mjs', 'sitemap-lib.mjs']) fs.copyFileSync(path.join(ROOT, 'scripts', f), path.join(dir, 'scripts', f));
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules'));
    const out = execFileSync('node', [path.join(dir, 'scripts/make-sitemap.mjs')], { cwd: dir, env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
    return { out, dist: (f) => (fs.existsSync(path.join(dir, 'dist', f)) ? fs.readFileSync(path.join(dir, 'dist', f), 'utf8') : null) };
  }

  test('with a real address it writes both files', () => {
    const { out, dist } = run({ VITE_PUBLIC_APP_URL: 'https://app.restoqr.xyz' });
    expect(out).toMatch(/wrote dist\/sitemap.xml and dist\/robots.txt/);
    expect(dist('sitemap.xml')).toContain('<loc>https://app.restoqr.xyz/pricing</loc>');
    expect(dist('robots.txt')).toContain('Sitemap: https://app.restoqr.xyz/sitemap.xml');
  });

  test.each([[''], ['http://localhost:5173'], ['https://YOUR-DOMAIN.com']])('with %j it skips the sitemap with a clear note and writes no address anywhere', (value) => {
    const { out, dist } = run({ VITE_PUBLIC_APP_URL: value });
    expect(out).toMatch(/sitemap.xml skipped: VITE_PUBLIC_APP_URL/);
    expect(dist('sitemap.xml')).toBeNull();
    expect(dist('robots.txt')).not.toMatch(/localhost|YOUR-DOMAIN|Sitemap/i);
  });

  test('the build chain runs it after the headers', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.scripts['build:headers']).toBe('node scripts/make-headers.mjs && node scripts/make-sitemap.mjs');
  });
});
