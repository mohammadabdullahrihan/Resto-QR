// What `make-sitemap.mjs` writes, kept free of file and process access so tests/sitemap.test.js can check it.

/** The public pages (docs/02 §4.0), in the order of the site's header, then the two legal pages. Keep in step with features/marketing/routes.jsx (tests/sitemap.test.js checks it). */
export const PUBLIC_PATHS = ['/', '/features', '/how-it-works', '/pricing', '/about', '/contact', '/privacy', '/terms', '/guest-privacy', '/guest-terms'];

// App areas that are not for search engines: staff, admin and super screens, sign-in screens, and the customer menu (its URL carries the table token).
export const PRIVATE_PATHS = ['/admin', '/staff', '/super', '/login', '/change-password', '/2fa', '/offline', '/r/'];

const PLACEHOLDER = /your[-_ ]?domain|yourdomain|example\.(com|org|net)|changeme|placeholder|[<>{}]/i;
const LOCAL = /^(localhost|.*\.localhost|.*\.local|.*\.test|.*\.internal|0\.0\.0\.0|\[.*\])$|^(127|10|192\.168)\.|^172\.(1[6-9]|2\d|3[01])\./i;

/**
 * The site's origin (`https://host`, no path, no trailing slash) from VITE_PUBLIC_APP_URL, or null when the value cannot go into a
 * public file: empty, not http(s), a placeholder such as YOUR-DOMAIN, or a localhost / private-network address.
 */
export function usableOrigin(value) {
  const raw = String(value ?? '').trim();
  if (!raw || PLACEHOLDER.test(raw)) return null;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (LOCAL.test(u.hostname) || !u.hostname.includes('.')) return null;
  return u.origin;
}

export function sitemapXml(origin, paths = PUBLIC_PATHS) {
  const urls = paths.map((p) => `  <url><loc>${origin}${p === '/' ? '/' : p}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/** robots.txt: crawlers may read the public pages and nothing else. The Sitemap line is written only with a usable origin. */
export function robotsTxt(origin) {
  const lines = ['User-agent: *', 'Allow: /', ...PRIVATE_PATHS.map((p) => `Disallow: ${p}`)];
  if (origin) lines.push('', `Sitemap: ${origin}/sitemap.xml`);
  return `${lines.join('\n')}\n`;
}
