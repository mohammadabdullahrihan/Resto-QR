# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Rule 0 — Spec first, every session

RestoQR is built **spec-driven**. The specification lives in `docs/` and is authoritative. Before executing **any** task (code, test, refactor, review, question about behaviour), read these six files in order with the Read tool — once per session, then re-read the relevant section whenever you touch that area:

1. `docs/01_PRD.md` — problem, personas, roles matrix, user stories, success metrics, **Non-Goals** (§7)
2. `docs/02_AppFlow.md` — routes, screens, button actions, **state machines**, error→UX mapping
3. `docs/03_UI_Spec.md` — design tokens (exact hex), typography, themes, component states
4. `docs/04_TRD.md` — **locked stack and exact versions**, folder layout, API conventions, security constraints
5. `docs/05_Schema.md` — collections, columns, indexes, tenant isolation, auth/token flow
6. `docs/06_Plan.md` — ordered checklist + progress log (**the current work queue**)

Do not rely on memory of these files, on the Bangla plan `RestoQR — পূর্ণাঙ্গ প্রজেক্ট প্ল্যান.txt` (historical reference; the docs win and list their own deltas in `01 §9`), or on guesses.

### Working loop
1. Take the **first unchecked task in `docs/06_Plan.md`** whose *Deps* are done. Do not skip ahead or batch phases. If the user asks for something else, do that, then tell them how it relates to the plan.
2. If the spec is **silent or contradictory, stop and ask the user.** Never invent endpoints, fields, screens, colours, dependencies or business rules. Put the answer in the right doc and add a line to the Decision log in `06_Plan.md`.
3. Anything in `01 §7 Non-Goals` is forbidden unless the user explicitly lifts it. Adding or upgrading a dependency outside the locked list in `04 §1` needs explicit approval.
4. Implement, with the tests named in the task's *Done when*. Run the checks below.
5. **After every completed step, update `docs/06_Plan.md` in the same change:** tick the box, append a row to the *Progress log* (date, task id, result, test counts), and fix any spec doc the change made stale. Never tick a box whose tests have not been run and passed; mark `[~]` plus the blocker if stuck.
6. Report to the user: what changed, test results, the next unchecked task. Do not commit or push unless asked. The repo is a single monorepo at the root (branch `main`); the GitHub remote `origin` exists and `main` has been pushed (`P1-11b` still tracks CI).

## Commands

```
npm run dev      # (repo root) database + API + web app in one terminal, free ports picked; Ctrl+C stops all. Two modes: REAL (default when restoqr-backend/.env holds a hosted MONGODB_URI, i.e. Atlas; the URI must end in the database name): connects to that database and seeds NOTHING, everything you do is live data. LOCAL (no hosted URI, or `DEV_DB=local npm run dev`): throw-away local MongoDB with demo and sample (padmapar) data and the logins printed
```

Two independent apps; run commands inside each directory. Node ≥ 20 (dev: 24), npm.

```
# restoqr-backend/  (Express 5, Mongoose 9, ESM, Jest)
cp .env.example .env        # set both JWT secrets (>= 32 chars). .env is gitignored
npm run db:dev              # local MongoDB replica set, no Docker needed (own terminal; data in .data/)
npm run db:check            # verifies connection + transactions
npm run dev                 # nodemon on :5000 — needs the DB above (or Atlas)
npm run seed                # idempotent: superadmin from SEED_SUPERADMIN_*, demo restaurant "demo" (menu, 6 tables, staff, PINs)
npm run seed:sample:live -- --live  # puts "padmapar" into the REAL database in MONGODB_URI with random logins printed once (`-- --remove` deletes it); see 06 D103
npm run seed:sample         # dev only, idempotent: invented restaurant "padmapar" (37 dishes, 12 tables, 8 people, 10 days of orders/payments/refunds through the real API, 8 orders live now); `-- --reset` rebuilds it. Logins print in the root `npm run dev` banner (owner@padmapar.test / Padmapar#2026; waiter PIN 4821, kitchen 7316)
npm run super:reset-2fa -- <email>  # break-glass: turn a superadmin's 2FA off (lost phone + recovery codes)
npm run docs:api            # regenerate ../docs/api.md from the route table (tests/apiDocs.test.js fails on drift)
npm test                    # all;  one file: npm test -- tests/auth.test.js -t "locks the account"
npm run test:coverage       # same + enforced coverage gates (CI runs this)
npm run lint

# restoqr-frontend/  (React 19, Vite 8, Tailwind 4, Vitest)  — conventions: restoqr-frontend/CONVENTIONS.md
npm run dev                 # :5173, proxies /api and /socket.io to :5000
npm test                    # one file: npm test -- tests/syncQueue.test.js
npm run lint
npm run build               # also generates the service worker
npm run check:bundle        # after build: customer first-load JS ≤ 170 kB gzip (active language's strings counted; CSS reported separately), no staff-only libs in it
npm run check:contrast      # WCAG ratios of every token pair (light, dark, kitchen board)
```
Before declaring a task done: backend `npm test && npm run lint`; frontend `npm test && npm run lint && npm run build && npm run check:bundle && npm run check:contrast`.
Demo logins after seeding: `owner|manager|cashier@demo.test` / `demo-password-123`; PIN login restaurant code `demo` → waiter `1111`, kitchen `2222`. Refund-approval PINs (not login PINs): manager `3333`, owner `4444`.

## Non-negotiable invariants (details in the docs)

- **Tenant isolation is in the data layer** (`restoqr-backend/src/plugins/tenant.js` + `AsyncLocalStorage`): every model with `restaurantId` is auto-scoped and **fails closed** with no context. Models import mongoose from `src/config/mongoose.js`, never `'mongoose'`. `restaurantId` comes only from the verified token, never from body/URL. A record in another tenant is **404**, never 403. Cross-tenant work uses `runUnscoped()` / `runWithTenant()` (they execute returned Mongoose queries inside the context because queries are lazy). Every new tenant collection ships with a cross-tenant test.
- **Never trust the client:** prices, totals, status, roles, `confirmedBy`/`receivedBy` are server-derived. Money is **integer paisa**. Orders/payments are idempotent (`clientOrderId`, `idempotencyKey`). Status changes use conditional updates; the server's status wins.
- **Auth:** superadmin 2FA (TOTP) is enforced by default in production and needs `TOTP_ENCRYPTION_KEY` (`openssl rand -hex 32`); tests pin a fixed key. 15-min access JWT held in memory only; rotating httpOnly refresh cookie (10 s reuse grace); table JWT for customers. Never log or return hashes, tokens, PINs.
- **Responses:** never send a Mongoose document to the client — map through `src/models/dto.js` (allowlists; `toPublicUser`, `toPublicRestaurant`, `toTenantRestaurant`). New response shapes get a new mapper + a no-secrets test.
- **Mirrored files:** `models/enums.js`, `utils/money.js`, `utils/pricing.js` in the backend have byte-identical copies in `restoqr-frontend/src/lib/` (separate deploy roots; `tests/enums.test.js` fails on drift; frontend CI also triggers on them). Change both together; keep these files import-free. Money is integer paisa; totals only via `computeTotals` (half-up on basis points).
- **Express 5:** `req.query` is read-only — use the in-repo `sanitize` middleware; do not add `express-mongo-sanitize`.
- **Errors:** throw `AppError` helpers; response shape `{ error: { code, message, details? } }`; new codes go into `02 §2.5` first.
- **Frontend:** no hex/arbitrary values, no `dark:` variants, no inline `style` (prod CSP) — design tokens only (`03`, enforced by `tests/tokenLint.test.js`); UI kit in `src/components/ui`; strings in `src/i18n/locales/<lng>/<area>.json` (one file per area). Never white text on `brand-600` or lighter (use `bg-primary text-primary-text`). Every user-facing string via `t()` with keys in **both** `bn.json` and `en.json`. Bangla is default; cash is "ক্যাশ", never "নগদ" (that is Nagad). Access token never in localStorage. Staff offline actions go through the Dexie outbox (`lib/syncQueue.js`).
- **Tests:** backend tests use `mongodb-memory-server`; `tests/setupEnv.js` pins MongoDB **7.0.14** (newer mongod builds abort on macOS 12). First run downloads the binary. No `.only`/`.skip` committed.

## Repo notes

- Layout and where each thing lives: `docs/04_TRD.md §2`. Status of what is built vs planned: `docs/06_Plan.md`.
- `.mcp.json` registers `context7`, `chrome-devtools`, `playwright` (local settings disable the first two). `.claude/agents/` has role subagents (backend-architect, backend-developer, frontend-developer, database-architect, security-auditor, test-engineer, code-reviewer, ui-ux-designer) and `.claude/skills/` + `.agents/skills/` hold design/frontend skills and a `replica-*` app-cloning pack — tooling, not application code.
- `.claude/settings.local.json` contains stale permission entries from another project (`justtrip-edu-web`); ignore them.
- No MongoDB/Docker is installed on the dev machine, and the owner does not want Docker for now: use `npm run db:dev` (or Atlas via `MONGODB_URI`). Docker is optional: `restoqr-backend/docker-compose.yml` is a replica set (`docker compose up -d --wait`); only CI has exercised it (`P1-09b`).
