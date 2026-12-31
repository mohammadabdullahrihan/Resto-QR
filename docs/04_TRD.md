# 04 — Technical Requirements (TRD)

> Status: **LOCKED for MVP**. Versions below are the **exact versions installed on 2026-12-19** (`package.json` ranges resolve to these). Do **not** add, remove, upgrade or swap a dependency without an explicit instruction from the owner; if a task seems to need one, stop and ask.
> Language: **JavaScript (ESM)** on both sides — no TypeScript in MVP. Runtime validation with Zod instead.

---

## 1. Locked stack

### 1.1 Runtime & infrastructure
| Concern | Decision |
|---|---|
| Node.js | **24.x LTS** (dev machine 24.13.1). `engines.node >=20` in `package.json`. |
| Package manager | **npm 11** (lockfiles committed; `npm ci` in CI). No yarn/pnpm. |
| Database | **MongoDB 7.0** (Atlas **M10+ in production**; M0 for staging only; local = `npm run db:dev` (Docker-free replica set); Docker `mongo:7` as a replica set is an optional alternative — see §1.4). |
| Realtime | Socket.IO 4.8 over the same Node process (single instance in MVP; Redis adapter only when a 2nd instance is needed). |
| Media | Cloudinary (signed direct upload). |
| Hosting | Frontend: Cloudflare Pages (prod) / Vercel (staging). API: VPS in Singapore or Mumbai (Nginx + PM2 or Docker); staging on Render/Railway. DNS: Cloudflare. TLS: Let's Encrypt / Cloudflare. Subdomains `app.` (SPA) and `api.` (API + WebSocket). |
| Monitoring | Sentry (errors), UptimeRobot (uptime), pino (logs). |

### 1.2 Backend (`restoqr-backend/`)
| Package | Version | Role |
|---|---|---|
| express | **5.3.0** | HTTP (Express 5: async errors propagate, `req.query` is read-only) |
| mongoose | **9.13.6** | ODM + tenant plugin |
| zod | **4.6.7** | all input validation |
| jsonwebtoken | **9.0.3** | access/refresh/table tokens (HS256) |
| bcryptjs | **3.0.3** | password & PIN hashing (cost 12; 4 in tests) |
| socket.io | **4.8.4** | realtime |
| helmet | **9.0.0** | security headers |
| cors | **2.8.6** | origin whitelist, credentials |
| cookie-parser | **1.4.7** | refresh cookie |
| express-rate-limit | **8.7.6** | rate limits |
| dotenv | **18.0.10** | env loading |
| cloudinary | **2.12.0** ✔ | signed upload params + `destroy` (P2-02) |
| *Google sign-in (D54)* | no new backend package | Firebase ID tokens are verified with `jsonwebtoken` against Google's published x509 certs (`securetoken@system.gserviceaccount.com`), checking RS256, `aud` = `FIREBASE_PROJECT_ID`, `iss`, `exp`, `email_verified`, `firebase.sign_in_provider` = `google.com` or `password` (D55, an email-link sign-in). A `password` token is accepted only after Firebase's `accounts:lookup` (public web key) shows the same `localId`, a verified email and **no password ever set** on the account, because Email/Password sign-up is open to anyone holding the web key and an unverified look-alike account could otherwise be taken over after the real owner uses an email link; any lookup failure refuses. No service-account key is needed. Env: `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_APP_ID` (optional); the three web values are public by design and are served to the SPA by `GET /auth/google/config`, so they live only in the backend `.env`. |
| *Subscription payments (D67)* | no package, no gateway | A manual record. `SUBSCRIPTION_PAY_NUMBER` is the bKash/Nagad number shown to owners (optional: without it the page tells them to contact RestoQR); `SUBSCRIPTION_FEE_PAISA` is the fee when no site offer runs (default 199900). The restaurant sends money to that number and submits the TrxID; the super admin confirms by hand. No card data, no funds held by the app (NG-16). |
| *Outlet groups (D71)* | no package | `Restaurant.groupId` and `User.groupId` (owner only); module `src/modules/outlets/` (owner routes) plus one super route; cross-tenant reads only through `runWithTenant(outletId)` with ids taken from the DB group lookup; no new dependency. |
| *Cloudflare Turnstile (D54)* | no package | the SPA loads `challenges.cloudflare.com/turnstile/v0/api.js` on the login/register screens only; the backend checks the token at `/siteverify`. Env: `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`. Production refuses to start with Google sign-in on and no Turnstile secret. |
| *Google Gemini API (D79)* | no package (plain `fetch` to the Generative Language REST API) | the site chat's free-text answers only: `POST /public/chat/message` calls it from the backend with `GEMINI_API_KEY` (never sent to the browser, never logged), model from `GEMINI_MODEL` (default `gemini-3.5-flash-lite`, checked live 2026-12-28); the visitor's name and phone are never sent; the request carries only the question, the last turns and a fixed grounding prompt; 12 s timeout, 1 600 output tokens, temperature 0.3 (thinking switched off for `gemini-2.5-flash*` so the budget is all answer); any failure degrades to the human hand-off (`200 {reply: null, unavailable: true}`). Optional: unset = chips and WhatsApp only. | the key is an owner-held secret (Vercel env). |
| `web-push@4.0.0` (D96) | MPL-2.0, exact version, no peer deps | alerts to staff phones: `modules/push/push.service.js` signs (VAPID) and sends a short JSON message to the address the phone's browser gave. Free: it talks only to the browsers' own push services. Only `fcm.googleapis.com`, `*.push.services.mozilla.com`, `*.notify.windows.com` and `*.push.apple.com` over https are accepted as addresses (no SSRF). Off unless `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` are all set (`npx web-push generate-vapid-keys`). Frontend: `public/push-sw.js` is loaded into the generated worker (`workbox.importScripts`). |
| pino / pino-http | **10.4.0 / 11.0.0** | structured logs with redaction |
| *dev:* jest 30.5.2 · supertest 7.3.2 · mongodb-memory-server 12.1.0 · eslint 10.17.0 (+ @eslint/js 10.0.1, globals 17.15.0) · nodemon 3.1.14 · pino-pretty 13.2.0 | | |

**To be added (locked versions; install exactly when the owning task starts):** `@sentry/node@11.28.0` (launch hardening). **Not allowed:** `express-mongo-sanitize` (breaks on Express 5 — our own `sanitize` middleware is used), `pdfkit`/`puppeteer` (QR sheet is a browser-print page), `moment`, `axios`, `lodash`, any ORM other than Mongoose.

### 1.3 Frontend (`restoqr-frontend/`)
| Package | Version | Role |
|---|---|---|
| react / react-dom | **19.3.1** | UI |
| react-router-dom | **7.18.8** | routing (data-router `createBrowserRouter`) |
| firebase | **13.5.1** | (D54/D55, owner request) the Firebase Authentication web SDK for Google sign-in and email-link sign-in. Imported dynamically (`import('firebase/app')`, `import('firebase/auth')`) only when someone presses a sign-in button on `/login`, `/register` or `/auth/email`, so it is in no first-load bundle and never in the customer bundle. In-memory persistence only; we sign out of Firebase as soon as we hold the ID token. |
| @tanstack/react-query | **5.108.9** | server state, cache, retry |
| zustand | **5.1.0** | client state (auth, cart, UI) |
| framer-motion | **^15.0.3** | (D40, owner request) page and list motion on the **public, staff, admin and super** screens only. `LazyMotion` + `m.*`, `reducedMotion="user"`; wrappers in `src/components/motion/`. **Never imported by the customer code, `components/ui`, `lib`, `stores` or `i18n`** (customer first load keeps its 150 kB budget and uses CSS motion); `tests/motion.test.jsx` and `check:bundle` enforce it |
| i18next / react-i18next | **27.2.15 / 18.0.3** | i18n (`bn` default, `en`) |
| dexie | **4.4.7** | IndexedDB outbox + cached menu |
| socket.io-client | **4.8.4** | realtime |
| @fontsource/noto-sans-bengali | **5.3.1** | self-hosted font |
| tailwindcss + @tailwindcss/vite | **4.3.5** | styling (CSS-first `@theme`) |
| vite | **8.4.4** | build/dev (+ @vitejs/plugin-react 6.3.1) |
| vite-plugin-pwa / workbox-window | **2.0.0 / 7.4.1** | service worker, manifest |
| *dev:* vitest 5.1.2 · jsdom 29.1.1 · @testing-library/react 16.3.3 · @testing-library/jest-dom 8.0.0 · fake-indexeddb 6.2.9 · eslint 10.17.0 + eslint-plugin-react-hooks 7.1.1 + eslint-plugin-react-refresh 0.5.8 · **@playwright/test 1.40.0 (exact)** | | |

**E2E dependency (approved by the owner 2026-12-20):** `@playwright/test@1.40.0`, pinned EXACT (dev only, never in the customer bundle). Reason: 1.40 expects Chromium revision 1091 (120.0.6099.28), which is the browser already cached on the dev machine and still runs on macOS 12; a newer Playwright would download a browser that does not. Never run `playwright install` locally; CI (Linux) may (`npx playwright install --with-deps chromium`). If the browser lives elsewhere set `CHROME_PATH`. Raise the version only together with a machine that can run the newer Chromium.

**To be added (locked):** `qrcode@1.5.4` (QR rendering in the print page), `browser-image-compression@2.0.2` (client resize before Cloudinary), `@sentry/react@11.28.0`, `lucide-react` (icons; pin the exact installed version in this table when first added). **Forms:** controlled inputs + Zod; no form library. **Not allowed:** redux, axios, moment/dayjs (use `Intl.DateTimeFormat` with `Asia/Dhaka`), CSS-in-JS, UI kits (MUI/Chakra/AntD), a second router.

### 1.4 Database note — transactions
MVP needs a few multi-document atomic writes (settle payment + mark orders paid + close session; create order + bump counter + attach to session). These use **MongoDB transactions**, which require a replica set. Therefore:
- **Dev (default, Docker-free):** `npm run db:dev` runs a persistent single-node replica set `rs0` on :27017 (binary from `mongodb-memory-server`, data in `restoqr-backend/.data/db`); `MONGODB_URI=mongodb://127.0.0.1:27017/restoqr?replicaSet=rs0`; verify with `npm run db:check`. (P1-09 ✔)
- Docker (optional — P1-09b): `restoqr-backend/docker-compose.yml` runs `mongo:7.0` as the replica set `rs0` (initiated by its own healthcheck): `docker compose up -d --wait`, same `MONGODB_URI` as above, then `npm run db:check`. CI job `docker-db` proves it; the dev machine has no Docker, so it has not been run locally.
- Tests use `MongoMemoryReplSet` (P1-10 ✔).
- Atlas is a replica set by default.
Where a single document suffices, prefer **conditional atomic updates** (`findOneAndUpdate({_id, status:from}, …)`) over transactions.

---

## 2. Repository structure

```
RestoQR/
├─ CLAUDE.md  .cursorrules                # agent entry points (read docs first)
├─ docs/                                  # 01_PRD … 06_Plan (this spec)
├─ RestoQR — পূর্ণাঙ্গ প্রজেক্ট প্ল্যান.txt   # original Bangla plan (reference only)
├─ restoqr-backend/
│  ├─ src/
│  │  ├─ config/        env.js (Zod-validated), db.js, mongoose.js (registers tenant plugin), cloudinary.js
│  │  ├─ plugins/       tenant.js
│  │  ├─ models/        one file per collection; import mongoose ONLY from ../config/mongoose.js
│  │  ├─ modules/       <feature>/{<feature>.routes.js, .service.js, .validation.js}
│  │  │                 auth ✔ · health ✔ · restaurants · users · menu · tables · public · orders · kitchen
│  │  │                 sessions · payments · refunds · reports · uploads · audit · calls
│  │  ├─ middleware/    auth.js ✔ (authenticate, requireRole) · tableAuth.js · validate.js ✔ · sanitize.js ✔
│  │  │                 rateLimit.js ✔ · errorHandler.js ✔
│  │  ├─ sockets/       index.js ✔ · events.js ✔ (constants) · emit.js ✔
│  │  ├─ jobs/          index.js ✔ (scheduler) · closeIdleSessions.js ✔ · cleanOrphanImages.js ✔ (plain setInterval started from server.js; claimed through the `jobRuns` collection so only one instance runs each job per interval; never started in tests)
│  │  ├─ scripts/       seed.js ✔
│  │  ├─ utils/         errors.js ✔ · logger.js ✔ · tenantContext.js ✔ · money.js ✔ · pricing.js ✔ · time.js ✔
│  │  ├─ app.js ✔  server.js ✔
│  ├─ tests/            *.test.js, helpers.js ✔, setupEnv.js ✔   (Jest, ESM via --experimental-vm-modules)
│  ├─ .env.example ✔  docker-compose.yml ✔  eslint.config.js ✔  jest.config.js ✔
├─ restoqr-frontend/
│  ├─ public/           favicon.ico, favicon-32.png, apple-touch-icon.png, icon-192/512.png, icon-maskable-512.png ✔ (RestoQR mark, brand orange)
│  ├─ src/
│  │  ├─ app/           App.jsx ✔ (public, sign-in, staff: data router) · CustomerApp.jsx ✔ (a table QR, `/r/...`: plain BrowserRouter; `main.jsx` picks one) · routes.jsx ✔ · providers
│  │  ├─ features/      customer/ waiter/ kitchen/ cashier/ admin/ super/ auth/ ✔(auth)
│  │  │                 each: pages/, components/, api.js (react-query hooks), store.js (if needed)
│  │  ├─ components/    ui/ (Button, Input, Chip, Sheet, Toast…) · StaffLayout ✔ · OfflineBadge ✔ · LanguageToggle ✔
│  │  ├─ lib/           api.js ✔ · auth.js ✔ · socket.js ✔ · offlineDb.js ✔ · syncQueue.js ✔ · enums.js ✔ · money.js ✔ · pricing.js ✔ (byte-identical mirrors of backend files) · format.js · theme.js
│  │  ├─ stores/        authStore.js ✔ · cartStore.js
│  │  ├─ i18n/          index.js ✔ · bn.json ✔ · en.json ✔
│  │  ├─ index.css ✔ (tokens)   main.jsx ✔
│  ├─ tests/            *.test.jsx|js (Vitest), setup.js ✔
│  ├─ e2e/              Playwright suite ✔: specs/ (offline + E1..E6), lib/ (actors, i18n, control client), stack.mjs (self-contained stack), README.md · playwright.config.js ✔
│  ├─ vite.config.js ✔  eslint.config.js ✔  index.html ✔  .env.example ✔
```
`✔` = exists today. Feature code never imports from another feature's folder; shared code goes in `components/`, `lib/`, `stores/`.

---

## 3. Third-party services & APIs

| Service | Used for | Interaction | MVP? | Constraints |
|---|---|---|---|---|
| **MongoDB Atlas** | primary DB | Mongoose over TLS | ✔ | Region Singapore/Mumbai; IP allow-list to API host; daily snapshots + monthly restore test; M0 never in production |
| **Cloudinary** | menu & logo images | **Browser → Cloudinary** direct signed upload; server only signs and calls `uploader.destroy` | ✔ (week 2) | `api_secret` never leaves server; preset: jpg/png/webp, ≤ 5 MB, incoming transform max 1600 px; folder `restoqr/{restaurantId}/menu` (logos `…/logo`); check free-plan credit limits before launch |
| **Sentry** | errors | `@sentry/node`, `@sentry/react`; scrub PII | launch | No request bodies, no tokens, no PINs |
| **UptimeRobot** | uptime | pings `GET /api/v1/health` | launch | health returns 503 when DB down |
| **Cloudflare** | DNS, Pages, TLS | — | launch | |
| Payment gateways (SSLCommerz/ShurjoPay/aamarPay/bKash/Nagad) | online payment | — | **NO (NG-01)** | Phase 2; verify legal & fee terms first; merchant credentials AES-256-GCM encrypted in DB; RestoQR never holds funds |
| Foodpanda/Pathao | order import | — | **NO (NG-06)** | no promise of API access |
| Email/SMS provider | notifications | — | **NO (NG-15)** | |

---

## 4. API conventions (apply to every endpoint)

- **Base:** `/api/v1`. JSON only. `Content-Type: application/json`, body limit **100 kB**.
- **Success:** resource JSON directly (`{ order: {…} }` / `{ items: […], nextCursor }`); creation → `201`; no-content → `204`.
- **Error envelope:** `{ "error": { "code": "UPPER_SNAKE", "message": "human", "details"?: [...] } }` (see `errorHandler.js`). Codes catalogue is in `02_AppFlow.md §2.5`; add new codes there first.
- **Validation:** every route has a Zod schema (`validateBody`; add `validateQuery`/`validateParams` as needed). Unknown keys are **stripped**. IDs validated as 24-hex ObjectIds before touching the DB.
- **Auth:** staff/admin → `Authorization: Bearer <access JWT>`; customer → `Authorization: Bearer <table JWT>` on `/public/*` only. A route accepts exactly one kind.
- **Tenant:** `restaurantId` is **only** read from the verified token. Request bodies/URLs/query strings must never supply it (Zod strips it).
- **Not-found policy:** a record in another tenant is indistinguishable from a missing one → `404 NOT_FOUND` (never 403).
- **Money:** integer **paisa** in DB and API (`price: 12000` = ৳120.00). Rounding: `Math.round` half-up on each *computed* amount (VAT, service charge) separately, computed on `subtotal`; `total = subtotal + vat + serviceCharge − discount`. Implemented once in `utils/pricing.js` (server) and mirrored for display in the frontend `lib/money.js`; **server value always wins**.
- **Time:** stored UTC (`Date`); API ISO-8601 strings; reports bucket by **Asia/Dhaka** day boundaries (`utils/time.js`).
- **IDs:** ObjectId strings. Public order tracking uses the ObjectId **plus** table-token ownership check (order must belong to token's `tableId`).
- **Pagination:** cursor-based `?limit=<=100 default 50>&cursor=<opaque>`; list responses `{ items, nextCursor }`. `GET /orders?since=<ISO>` for backfill.
- **Idempotency:** order creation by `clientOrderId` (UUID v4, unique per restaurant); payments by `idempotencyKey` (UUID, unique per restaurant). Replays return the **original** resource with `200` (not `409`).
- **Concurrency:** status changes via conditional update; edits carry `updatedAt` for last-write-wins with both versions in the audit log.
- **Endpoints:** the authoritative list is `docs/02_AppFlow.md §5` + plan §REST; each new endpoint is added to `06_Plan.md` before implementation. Implementation order and exact payloads are fixed by the tasks in Phase 2.

### Rate limits (per IP unless stated)
| Scope | Limit |
|---|---|
| `/api/v1/*` general | 300 / min |
| `POST /auth/login` | 10 failures / 15 min (+ per-account lock: 5 failures → 5 min) |
| `POST /auth/pin-login` | 5 failures / 5 min per (slug, IP) |
| `POST /public/orders` | 10 / 10 min per (IP, tableId) |
| `POST /public/calls` | 1 / 60 s per tableId |
| Refund approval PIN | 3 failures / 5 min per approver (stored on user) |

---

## 5. Security constraints (hard requirements)

1. **Tenant isolation is a data-layer invariant.** All tenant-owned schemas declare `restaurantId`; the Mongoose tenant plugin injects/stamps it; no context ⇒ `TenantContextError`. Raw driver access (`Model.collection`, `$lookup` across tenants, `mongoose.connection.db`) is **forbidden** in feature code. `runUnscoped` only in: auth lookups, seed, jobs, superadmin routes.
2. **Authentication:** access JWT 15 min (HS256, secret ≥ 32 chars, separate secrets for access/refresh/table); refresh = random-jti JWT stored server-side, httpOnly + Secure + SameSite=Strict, path `/api/v1/auth`, **rotated on every use**, family revocation on reuse beyond a 10 s grace; table JWT 4 h, `typ:'table'`, accepted only by table-auth middleware.
3. **Passwords/PINs:** bcrypt cost 12; passwords ≥ 10 chars; PIN 4–6 digits, unique per restaurant (checked on create/reset by comparing against existing hashes); constant-time dummy compare when user/slug unknown; generic errors.
4. **Authorization:** server-side `requireRole` on every non-public route; object-level checks (e.g. customer can only read orders of **their** table).
5. **Input:** Zod on all inputs; `sanitize` strips `$`/dotted keys; strings trimmed and length-capped; reject unknown enum values.
6. **Output:** never serialize `passwordHash`, `pinHash`, token hashes (`select:false` + explicit DTO mappers).
7. **Transport/headers:** HTTPS only in staging/prod; `helmet()` defaults; CORS whitelist from `CLIENT_ORIGINS` (exact origins, credentials on); `trust proxy = 1` behind Nginx. **SPA host CSP** (Cloudflare `_headers`): `default-src 'self'; img-src 'self' data: https://res.cloudinary.com; connect-src 'self' https://api.<domain> wss://api.<domain> https://*.sentry.io https://api.cloudinary.com; font-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`.
8. **CSRF:** cookie auth only on `/auth/refresh` and `/auth/logout`; protected by SameSite=Strict + CORS whitelist + requiring `Content-Type: application/json`. Access token is a header (not a cookie), so other routes are not CSRF-exposed.
9. **Client storage:** access token **memory only**; no tokens/PII in localStorage/IndexedDB. IndexedDB may hold the outbox (order payloads) and cached menu; cleared on logout.
10. **Uploads:** server signs only for `manager|owner`; folder derived from token's `restaurantId`; on save the server verifies `publicId` starts with `restoqr/{restaurantId}/`; destroy old asset on replace/delete; weekly orphan cleanup job.
11. **Audit:** append-only `auditLogs` for refunds (request/approve/deny), price changes, staff changes, order edits/cancellations, settings changes, restaurant suspend. No update/delete code path; model hooks block them (✔B).
12. **Secrets:** env vars only; `.env` never committed (`.gitignore` ✔); per-environment values; Cloudinary `api_secret`, JWT secrets, DB URI never logged or sent to the client; pino redaction list maintained (`logger.js`).
13. **Logging:** no PII, tokens, PINs, passwords, full bodies. Log request id, route, status, latency, tenant id, user id.
14. **Dependencies:** `npm audit --omit=dev` in CI must show 0 high/critical; lockfile committed; no postinstall scripts from unknown packages.
15. **Super admin:** separate login screen route, IP logged, **2FA (TOTP, RFC 6238 on `node:crypto`, no extra dependency) ✔B**. `SUPERADMIN_2FA_REQUIRED` defaults **on in production**: a superadmin without 2FA gets a limited session that can only enrol (`POST /auth/2fa/enroll` → seed + `otpauth://` URI, `POST /auth/2fa/activate` → first valid code switches it on and returns 10 recovery codes once). Once enrolled, `POST /auth/login` returns `{twoFactorRequired, challengeToken}` (5-min, no role, opens nothing) and `POST /auth/2fa/verify {challengeToken, code}` completes the sign-in with a 6-digit code (±1 step, never reused) or a recovery code. Wrong codes share the 5-strike account lock. Lost phone **and** codes: `npm run super:reset-2fa -- <email>` from the server (audited).
16. **Customer privacy:** no name/phone collected in MVP (NG-09).
17. **Payments (MVP):** record-keeping only; TrxID unique per restaurant (sparse unique index); never store card numbers (NG-16).
18. **Backups:** daily automated; monthly restore drill documented in `docs/ops` (created at launch).

---

## 6. Realtime protocol

- Auth: `io(url,{auth: cb => cb({token})})` — staff: access JWT; customer: table JWT (`typ:'table'`). Middleware verifies the token and re-checks the account in the database (inactive user, changed role, suspended restaurant, rotated QR or inactive table are all refused; limited sessions cannot connect), then sets `socket.data.who`. Revocation (suspend restaurant, deactivate user, reset PIN, change role, rotate QR, deactivate table) also disconnects the live sockets (`sockets/emit.js` `drop*`). Event/room names live only in `sockets/events.js`; emits go through `emitSafe` after commit and never fail the request.
- Rooms (server-assigned only — clients never choose rooms): `r:{restaurantId}:waiters`, `r:{restaurantId}:kitchen`, `r:{restaurantId}:table:{tableId}`, `r:{restaurantId}:all` (restaurant-wide events: `menu:updated`, `settings:updated`; every staff role joins it).
- Events (server → client). Payloads are **minimal DTOs**, never full documents with internal fields:
  | Event | Room(s) | Payload |
  |---|---|---|
  | `order:new` | waiters | `{ id, orderNo, tableId, tableLabel, itemCount, total, placedAt }` |
  | `order:confirmed` | kitchen, table | `{ id, orderNo, tableLabel, items[], confirmedAt }` |
  | `order:rejected` | table | `{ id, reasonCode, note? }` |
  | `order:status` | waiters, kitchen?, table | `{ id, status, at }` |
  | `call:new` | waiters | `{ id, tableId, tableLabel, type: 'waiter'|'bill', at }` |
  | `call:handled` | waiters | `{ id }` (so other waiters' devices drop the call) |
  | `menu:updated` | all | `{ itemId, isAvailable }` or `{ version }` |
- Clients treat sockets as a **hint**: after any reconnect they call the REST backfill. Sockets are never the only path to state (customer falls back to 10 s polling).
- Emit **after** the DB write commits; failure to emit never fails the HTTP request.

---

## 7. Offline & PWA rules
- Precache app shell (Workbox `generateSW`, ✔B). Navigation fallback excludes `/api/` and `/socket.io/`.
- **Menu JSON** (`GET /public/r/:slug/t/:token` and staff menu list): stale-while-revalidate runtime cache `menu-json` (max 5 entries, 7 days). Also mirrored into Dexie table `menuCache` for waiter manual orders.
- **Cloudinary images:** `CacheFirst`, cache `menu-images`, ≤ 120 entries, 30 days ✔B.
- **API mutations are never cached by the SW.** Offline mutations go through the Dexie outbox only (`enqueue(type,payload)`), item types in MVP: `order` (waiter manual order) and `status` (served/preparing/ready).
- Outbox item = `{ id, type, payload, clientId (UUID), status, attempts, nextTryAt, createdAt }`. Send order = FIFO per type. Triggers: `online`, `visibilitychange→visible`, 30 s interval (✔B). Backoff `min(2^n s, 5 min)`.
- **Server wins** on status; on `ORDER_STATE_INVALID` the item is parked and surfaced (not silently dropped).
- Cart (customer) persisted in `localStorage` (not secret). Outbox cleared on logout.
- iOS Safari has no Background Sync → never depend on it.
- **Two manifests (D99):** the staff app (`manifest.webmanifest`, scope `/`, opens `/login`) and the guest app (`public/guest.webmanifest`, id/start `/r/scan`, scope `/r/`). `public/guest-init.js` swaps the link on `/r/...` pages and keeps the early `beforeinstallprompt`; it is a plain same-origin script (CSP `script-src 'self'`) and costs the guest JS budget nothing. The QR scanner uses the browser's `BarcodeDetector` (no dependency); the scan screen is a lazy chunk (`ScanPage`), not counted in the first load.

---

## 8. Quality gates

### 8.1 Tests
| Layer | Tooling | Must cover |
|---|---|---|
| Backend unit/integration | Jest 30 + Supertest + MongoMemoryReplSet (Mongo 7.0.14 pinned via `MONGOMS_VERSION`) | every route: happy path, validation, authz (each role), **cross-tenant 404**, idempotency, state-machine illegal transitions, pricing math, refund rules, rate limits |
| Frontend unit | Vitest 5 + Testing Library + fake-indexeddb | guards, stores, outbox, money/format, i18n key parity |
| E2E (Phase 4) | Playwright 1.40.0 (exact, see §1.3) against a self-contained stack: in-memory MongoDB + the real API + a production build served by `vite preview` (`restoqr-frontend/e2e/`, `npm run test:e2e`, see `e2e/README.md`) | offline shell (P4-13) and the 6 golden journeys E1..E6 in `06_Plan.md` P4 (P4-14..P4-19); one browser context per role, Bangla strings read from the locale files, 1 worker |
- **Coverage gate** (`npm run test:coverage`, thresholds in `jest.config.js`, run by CI) for `utils/pricing`, `modules/orders`, `modules/payments`, `modules/refunds`, `plugins/tenant`: ≥ **90 % lines & branches**. Overall ≥ 70 %.
- Tests never hit the network or a real DB. No `.only`/`.skip` committed.
- `npm test`, `npm run lint` and `npm run build` (frontend) must pass before any task is marked done.

### 8.2 Performance budgets
- Customer route JS (gzip) **≤ 170 kB** (raised from 150 by the owner, D101) (excludes staff code — code-split per feature; note: current main chunk is 172 kB gz → fix task P3-02: lazy-load socket.io-client/Dexie out of the customer entry). **Measured 149.6 kB on 2026-12-29** (D92 work): the guest gets `CustomerApp` instead of the full route table. Files that must be part of the guest's first load are named `Customer*` (the checker counts them); a guest feature that is not needed on the first screen goes into a lazy chunk with another name.
- Customer LCP ≤ 2.5 s on throttled "Fast 4G", CLS < 0.05.
- API p95 < 300 ms for reads, < 500 ms for writes (excl. network) at pilot load; order→KDS socket latency p95 < 2 s.
  - Checked by `npm run perf` in `restoqr-backend` (autocannon, 30 tables, dev-only); how to run it and the measured numbers: `docs/ops/performance.md`.
- Menu payload ≤ 150 kB gzip for 300 items (no embedded images).
- DB: every query pattern has a supporting index (listed in `05_Schema.md`); no collection scans on hot paths; verify with `explain()` in tests for `orders` list.

### 8.3 Lint/format
ESLint flat config (✔B), `no-unused-vars` error, React hooks rules, no `console.log` in `src/` (use pino / none). Prettier is **not** installed; match surrounding style (2 spaces, single quotes, semicolons, trailing commas, 120 cols).

---

## 9. Environments, config & CI/CD

| Env | Frontend | API | DB |
|---|---|---|---|
| dev | `vite` :5173 (proxy `/api`, `/socket.io` → :5000) | `nodemon` :5000 | Docker replica set |
| staging | Vercel/Netlify | Render/Railway | Atlas M0 |
| prod | Cloudflare Pages | VPS Singapore/Mumbai (Nginx + PM2/Docker) | Atlas M10+ |

**Backend env vars** (validated in `config/env.js`; missing/invalid ⇒ process exits): `NODE_ENV, PORT, MONGODB_URI, CLIENT_ORIGINS, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, JWT_TABLE_SECRET ✔, TABLE_TOKEN_TTL ✔, ACCESS_TOKEN_TTL, REFRESH_TOKEN_TTL_DAYS, REFRESH_REUSE_GRACE_SECONDS, BCRYPT_COST, ACCOUNT_CACHE_TTL_MS ✔, CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_UPLOAD_PRESET (optional) ✔, JOBS_ENABLED (default true) ✔, SENTRY_DSN (optional), SEED_SUPERADMIN_EMAIL, SEED_SUPERADMIN_PASSWORD`.
**Frontend env vars:** `VITE_API_BASE`, `VITE_DEV_API_TARGET`, `VITE_SENTRY_DSN` (optional), `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_REALTIME` (optional; `off` = this build never opens a socket and polls every 10 s, for an API host without Socket.IO, D104; leave unset or `on` otherwise), `VITE_CONTACT_PHONE` (optional, digits with country code, e.g. `8801XXXXXXXXX`: when set the public home shows call and WhatsApp buttons, when empty it shows none). Nothing secret ever has a `VITE_` prefix.

**CI (GitHub Actions, on push/PR to `main`):** install (`npm ci`) → lint → test (both apps) → frontend build → `npm audit --omit=dev` → (main only) deploy. A red CI blocks merge.
**Git:** trunk-based, short branches, Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`), one logical change per commit. **One monorepo at the repo root** (branch `main`); GitHub remote + CI are tasks P1-11b/c.
**Database changes:** Mongoose schema changes that alter indexes ship with an idempotent script in `restoqr-backend/src/scripts/migrations/NNN-name.js`; `autoIndex` is **off in production** (indexes created by the migration run).

---

## 10. Conventions agents must follow
1. Feature module layout: `routes → (validate) → service → model`. Routes contain no business logic; services contain no `req/res`.
2. Every service function that reads/writes tenant data runs inside the request's tenant context (middleware sets it). Background jobs wrap each tenant in `runWithTenant`.
3. Errors: throw `AppError` helpers from `utils/errors.js`; never `res.status(500)` manually.
4. Never trust the client: prices, totals, `restaurantId`, status, roles, `confirmedBy`, `receivedBy` are all server-derived.
5. i18n: no user-facing literal in JSX; add keys to **both** `bn.json` and `en.json` (a test asserts key parity).
6. Colours/spacing from tokens only (`03_UI_Spec.md`).
7. Small commits; update `docs/06_Plan.md` checkboxes in the **same** commit as the work.
8. If the spec is silent or contradictory, **stop and ask** — do not invent. Record the answer in the relevant doc.
