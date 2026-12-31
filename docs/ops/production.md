# Production hardening and deploy checklist (P4-22, P4-05)

## One-time setup
1. **Atlas:** cluster in the region chosen by the owner (Singapore or Mumbai), IP access list = the API host only, backups on (see `restore.md`).
2. **Database user, least privilege.** Create a custom role in Atlas (Database Access → Custom Roles) and give the app user only that role:
   - on database `restoqr`, all collections **except** `auditlogs`: actions `find`, `insert`, `update`, `remove`, `createIndex`, `collStats`, `listIndexes`;
   - on `auditlogs`: `find`, `insert`, `createIndex`, `listIndexes` only. The application treats the audit trail as append-only (the model refuses updates and deletes); this makes the database refuse them too.
   - use a **separate admin user** (with `dropIndex`) for `npm run db:indexes` if the sync needs to drop an obsolete index, then remove that access.
3. **`NODE_ENV=production`** (without it the server runs with development defaults and logs a warning: no Secure cookie, no mandatory 2FA, one shared rate-limit bucket behind the proxy), and exactly **one** proxy hop in front of the API (`trust proxy` is 1). **Secrets** in the host's environment (never in git): `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_TABLE_SECRET` (each at least 32 random characters, all three different), `TOTP_ENCRYPTION_KEY` (`openssl rand -hex 32`; **required in production**, the server refuses to start without it), `MONGODB_URI`, `CLIENT_ORIGINS` (exact SPA origin(s), comma separated), Cloudinary keys **and `CLOUDINARY_UPLOAD_PRESET`** (the server refuses to start in production without the preset when Cloudinary is configured: in Cloudinary, Settings > Upload > add an upload preset, *signed*, allowed formats `jpg,png,webp`, max file size 5 MB, max 1600 px, and put its name here), optional `SENTRY_DSN`/`SENTRY_RELEASE`.
4. **Reverse proxy (Nginx/Caddy):** HTTPS only, HTTP to HTTPS redirect, WebSocket upgrade for `/socket.io`, forward `X-Forwarded-*`. The API sets `trust proxy = 1`, so exactly one proxy hop must sit in front.

## Every deploy
1. `cd restoqr-backend && npm ci --omit=dev`
2. `npm run db:indexes` (production runs with `autoIndex` off: **indexes are only created by this command**). The unique indexes (idempotency keys, `trxId`, order numbers) are what make retries safe, so a failure here blocks the deploy.
3. Restart the API with `NODE_ENV=production`.
4. Frontend: `cd restoqr-frontend && npm ci && npm run build && API_ORIGIN=https://api.<domain> npm run build:headers`, then upload `dist/` to the SPA host (the `_headers` file carries the CSP, `frame-ancestors 'none'`, nosniff, no-referrer). Set `VITE_API_BASE`, `VITE_PUBLIC_APP_URL` (the origin QR codes point to), `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_SENTRY_DSN` at build time.
5. Verify the live headers: `cd restoqr-frontend && npm run check:headers -- https://app.<domain> https://api.<domain>` (exit code 1 on any missing header or a CORS wildcard).

## Production smoke (after each deploy)
- `GET /health` is 200 and 503 when the database is down.
- Log in as the owner; the refresh cookie is `HttpOnly; Secure; SameSite` (browser devtools → Application → Cookies).
- A superadmin without 2FA can only reach the enrolment screen.
- Scan a table QR on a phone over mobile data: menu loads, an order reaches the waiter inbox, the waiter's confirm shows it on the kitchen board.
- Kill the Wi-Fi on the waiter tablet, place a manual order, restore Wi-Fi: it appears once.

## Logs
Pino JSON to stdout; the redaction list (passwords, PINs, tokens, cookies, authorization header) is in `src/utils/logger.js`. Never raise the level above `info` in production without checking a sample of lines for secrets.

## Rollback
Backend: redeploy the previous tag; indexes are additive, so no database rollback is needed unless a schema change dropped data (then use `restore.md`). Frontend: redeploy the previous `dist/` (the service worker updates on the next visit through the "new version" prompt).

## Owner's chosen hosts: Vercel (API) + Netlify (web)
Files: `restoqr-backend/src/app.js` (its default export is the Vercel request handler; `api/index.js` re-exports it) + `vercel.json` (Vercel), `netlify.toml` (Netlify), `render.yaml` (a ready alternative for the API).
1. **Vercel (API):** project root directory `restoqr-backend`; paste the values of `.env.production` into Environment Variables; deploy. Check `https://<project>.vercel.app/api/v1/health` returns `{"status":"ok","db":"up"}`. Run `npm run db:indexes` once from your own computer with the production `MONGODB_URI` (serverless never builds indexes).
2. **Netlify (web):** import the repo (it reads `netlify.toml`). Environment variables: `VITE_PUBLIC_APP_URL`, `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_CONTACT_PHONE`, `API_ORIGIN` (the Vercel origin). Keep `VITE_API_BASE` empty. Edit the first redirect in `netlify.toml` to your Vercel address.
3. Put **every** address the web app answers on in the API's `CLIENT_ORIGINS` (comma-separated, exact origins, no trailing slash) and redeploy the API. The owner's live site: `CLIENT_ORIGINS=https://restoqrbd.netlify.app,https://restoqrbd.com,https://www.restoqrbd.com` (add the last two once the custom domain is connected in Netlify > Domain management; set `restoqrbd.com` as the primary domain so Netlify redirects the others to it). Then set `VITE_PUBLIC_APP_URL=https://restoqrbd.com` in Netlify (sitemap, canonical and share links) and trigger a deploy. The `/api` proxy in `netlify.toml` needs no change for a custom domain. Printed table QR codes carry the address they were printed on, so print them after the primary domain is final.
4. **Why the proxy:** the refresh cookie is `SameSite=Strict`; a `*.netlify.app` page calling a `*.vercel.app` API is cross-site and the cookie would never be sent (every reload would log staff out). Netlify forwards `/api` to Vercel, so the browser only talks to one site.

**What Vercel cannot do (known limits, decision D34, and what D104 does about it):** no Socket.IO. `netlify.toml` sets `VITE_REALTIME=off`, so the web app never opens a socket and every live staff list refetches every 10 s while the screen is in front (admin dashboard 20 s), with the sound/toast/highlight for a new order or call raised from the poll, a strip with the refresh age and a Refresh button, and the customer page polling every 10 s. Honest limits: news is up to ~10 s late; **a locked or background screen makes no sound** (only the phone push can reach it, and on Vercel push is kept alive after the response with `waitUntil`, not yet seen on a real phone); more open screens mean more requests. Moving to Render or a VPS later: remove `VITE_REALTIME` from `netlify.toml` and redeploy; the background jobs do not run (idle tables are not auto-closed, orphaned images are not deleted); rate limits are per function instance and every request reaches Vercel from Netlify's address, so IP-based limits are weak (the database-backed protections, account lockout and PIN brakes, still work). For a pilot with real staff, move the API to Render (`render.yaml`) or a VPS: change only the redirect target in `netlify.toml` and the API host.
