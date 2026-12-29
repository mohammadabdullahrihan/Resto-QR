import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'node:path';

// Dev only: the sample restaurant's dish photos (dev-assets/sample-dishes, see CREDITS.md there) are served at /sample-dishes/.
// They are not in `public/`, so they never reach a production build or the service worker's precache.
const devSampleDishes = () => ({
  name: 'restoqr-dev-sample-dishes',
  apply: 'serve',
  configureServer(server) {
    const dir = path.resolve(import.meta.dirname, 'dev-assets/sample-dishes');
    server.middlewares.use('/sample-dishes', (req, res, next) => {
      const file = path.join(dir, path.basename(decodeURIComponent((req.url ?? '').split('?')[0])));
      if (!file.endsWith('.jpg') || !fs.existsSync(file)) return next();
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return fs.createReadStream(file).pipe(res);
    });
  },
});

// Build only: the share-preview tags that need the site's own address (og:url, og:image, twitter:image). Link-preview robots do not run
// scripts, so these must be in the HTML itself. Without a real https VITE_PUBLIC_APP_URL nothing is added (never a placeholder address).
const seoHtml = () => {
  let origin = null;
  return {
    name: 'restoqr-seo-html',
    apply: 'build',
    configResolved(config) {
      const set = String(loadEnv(config.mode, config.envDir || process.cwd(), 'VITE_').VITE_PUBLIC_APP_URL ?? '').trim();
      try {
        const u = new URL(set);
        if (u.protocol === 'https:' && u.hostname.includes('.') && !/your[-_ ]?domain|example\.|placeholder/i.test(set)) origin = u.origin;
      } catch {
        /* no usable address */
      }
    },
    transformIndexHtml(html) {
      if (!origin) return html;
      const tags = `    <meta property="og:url" content="${origin}/" />
    <meta property="og:image" content="${origin}/og.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:image" content="${origin}/og.png" />
`;
      return html.replace('    <!-- og:url', `${tags}    <!-- og:url`);
    },
  };
};

const API = process.env.VITE_DEV_API_TARGET || 'http://localhost:5000';

export default defineConfig({
  plugins: [
    devSampleDishes(),
    seoHtml(),
    react(),
    tailwindcss(),
    VitePWA({
      // 'prompt': a new service worker waits until the user taps "Update" (lib/pwa.js shows the prompt), so a
      // waiter is never reloaded mid-order. Registration goes through virtual:pwa-register (lib/pwa.js).
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'favicon-32.png', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'RestoQR',
        short_name: 'RestoQR',
        lang: 'bn',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#f8f7f5',
        theme_color: '#ea580c',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The precached app shell is the offline fallback: every navigation (never /api or /socket.io) gets index.html,
        // and the app draws its own offline states.
        navigateFallback: 'index.html',
        // sitemap.xml and robots.txt are real files for crawlers (scripts/make-sitemap.mjs), not app routes.
        navigateFallbackDenylist: [/^\/api\//, /^\/socket\.io\//, /^\/sitemap\.xml$/, /^\/robots\.txt$/],
        cleanupOutdatedCaches: true,
        importScripts: ['push-sw.js'], // alerts to staff phones (D96): public/push-sw.js is loaded into the generated worker
        runtimeCaching: [
          {
            // The public QR entry (restaurant + table + menu): stale-while-revalidate, 04 §7. This is the ONLY /api
            // response the service worker keeps: staff, auth and every mutation always go to the network.
            // The table session token inside it is never stored (cacheWillUpdate strips it) and a request that
            // carries no session is never answered from the cache (cachedResponseWillBeUsed), so the worker can
            // neither leak nor replay a token. These plugin functions are inlined into the generated worker,
            // so they must not reference anything outside themselves.
            urlPattern: ({ url, request }) => request.method === 'GET' && /^\/api\/v1\/public\/r\/[^/]+\/t\/[^/]+$/.test(url.pathname),
            handler: 'NetworkFirst', // fresh table token / revoked QR when online; the cached copy only when the network is slow or down
            options: {
              cacheName: 'menu-json',
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 5, maxAgeSeconds: 7 * 86400 },
              cacheableResponse: { statuses: [200] },
              plugins: [
                {
                  cacheWillUpdate: async ({ response }) => {
                    if (!response || response.status !== 200) return null;
                    const body = await response.clone().json().catch(() => null);
                    if (!body || typeof body !== 'object') return null;
                    delete body.sessionToken;
                    const headers = new Headers(response.headers);
                    headers.delete('content-length');
                    headers.delete('set-cookie');
                    return new Response(JSON.stringify(body), { status: 200, statusText: response.statusText, headers });
                  },
                  cachedResponseWillBeUsed: async ({ request, cachedResponse }) => (request.headers.get('authorization') ? cachedResponse : null),
                },
              ],
            },
          },
          {
            urlPattern: ({ url }) => url.hostname === 'res.cloudinary.com',
            handler: 'CacheFirst',
            options: { cacheName: 'menu-images', expiration: { maxEntries: 60, maxAgeSeconds: 30 * 86400 }, cacheableResponse: { statuses: [0, 200] } },
          },
          {
            // The 3D icons (nav, KPI cards, empty states): small, never change under the same name, and the staff screens must
            // still show them when the internet is gone. Same-origin, so a plain 200 is the only thing kept.
            urlPattern: ({ url }) => url.pathname.startsWith('/brand/3d/'),
            handler: 'CacheFirst',
            options: { cacheName: 'brand-3d', expiration: { maxEntries: 40, maxAgeSeconds: 180 * 86400 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        // Locale JSON chunks get a recognisable name (locale-<lng>-<area>) so scripts/check-bundle.mjs can count
        // only the active language's strings, the way a real first load fetches them.
        chunkFileNames: (chunk) => {
          const m = /\/locales\/(bn|en)\/([\w-]+)\.json/.exec(chunk.facadeModuleId ?? '');
          return m ? `assets/locale-${m[1]}-${m[2]}-[hash].js` : 'assets/[name]-[hash].js';
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: API, changeOrigin: true },
      '/socket.io': { target: API, ws: true },
    },
  },
  // e2e/ holds the Playwright suite (`npm run test:e2e`); Vitest must never try to run those specs.
  test: { environment: 'jsdom', globals: true, setupFiles: './tests/setup.js', testTimeout: 20000, exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**', '.e2e-dist/**'] },
});
