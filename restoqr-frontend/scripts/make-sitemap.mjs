// Writes dist/sitemap.xml and dist/robots.txt from VITE_PUBLIC_APP_URL (run after `npm run build`; part of `npm run build:headers`).
//   VITE_PUBLIC_APP_URL=https://app.example.org npm run build:headers
// The value comes from the environment or from the .env files Vite reads (Vite's own loader, no new dependency). A value that cannot go into a
// public file (empty, localhost, a YOUR-DOMAIN placeholder, not http/https) is NOT written: sitemap.xml is skipped with a note, and
// robots.txt is written without its Sitemap line, so no placeholder ever reaches a search engine.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { robotsTxt, sitemapXml, usableOrigin } from './sitemap-lib.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
if (!fs.existsSync(dist)) {
  console.error('dist/ not found: run `npm run build` first');
  process.exit(1);
}

const configured = loadEnv('production', root, 'VITE_').VITE_PUBLIC_APP_URL;
const origin = usableOrigin(configured);

fs.writeFileSync(path.join(dist, 'robots.txt'), robotsTxt(origin));
if (origin) {
  fs.writeFileSync(path.join(dist, 'sitemap.xml'), sitemapXml(origin));
  console.log(`wrote dist/sitemap.xml and dist/robots.txt (${origin})`);
} else {
  console.log('sitemap.xml skipped: VITE_PUBLIC_APP_URL is empty, a placeholder or a local address. Set it to the live address (https://...) in the build environment.');
  console.log('wrote dist/robots.txt without a Sitemap line');
}
