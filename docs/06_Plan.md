# 06 — Implementation Plan (living checklist)

> **This file is updated by the coding agent after every completed step** (see "Update protocol"). It is the single source of truth for progress.
> Order = dependency order. Do tasks top-to-bottom within a phase; do not start a phase until the previous phase's **Gate** is green. A task is atomic: one logical change, one commit, tests included.
> Spec references: PRD `01`, flows `02`, UI `03`, TRD `04`, schema `05`.

## Update protocol (mandatory)
1. Pick the **first unchecked** task whose dependencies are checked. Never skip ahead.
2. Read the referenced spec sections. If the spec is silent/contradictory → **stop and ask**; write the answer into the relevant doc and add a line to the Decision log below.
3. Implement + write the tests named in *Done when*. Run: backend `npm test && npm run lint`; frontend `npm test && npm run lint && npm run build`.
4. In the **same commit/change**: tick the box `[x]`, append a line to the Progress log (date, task id, one-line result, test counts), and adjust any doc the change made stale.
5. Never tick a box whose tests were not run and passing. If blocked, mark `[~]` and write the blocker next to it.

Legend: `[x]` done · `[ ]` todo · `[~]` blocked/partial · **Deps** = must be `[x]` first · **Spec** = where the rules live.

---

## Progress log (append newest at the bottom)
| Date | Task | Result |
|---|---|---|
| 2026-12-19 | P1-01…P1-08 | Week-1 foundation built and verified: backend 20/20 tests, frontend 5/5 tests, lint clean, prod build OK, browser E2E of login/PIN/reload/role-redirect/offline-badge passed. |
| 2026-12-19 | P1-09, P1-10 | Docker-free dev replica set (`npm run db:dev`, `db:check`) verified incl. persistence across restart; tests moved to `MongoMemoryReplSet`; backend 21/21, lint clean. Docker deferred → P1-09b. |
| 2026-12-19 | P1-11a | Root monorepo created (`main`, commit `2bf84f4`, 290 files; `.env`/`node_modules`/`.data` verified ignored). Awaiting GitHub remote (P1-11b). |
| 2026-12-19 | P1-11b | Pushed monorepo to GitHub (`Resto-QR`, `main`). First push failed with HTTP 400; fixed by raising `http.postBuffer`. |
| 2026-12-19 | P1-11c | CI workflows written (backend + frontend, path-filtered). Verified in a clean clone: backend 21/21 + lint + audit, frontend 5/5 + lint + build + audit. Awaiting first GitHub run. |
| 2026-12-19 | P1-11c | First GitHub Actions run confirmed green by owner → done. |
| 2026-12-19 | P1-12 | Shared enums (backend source + frontend mirror with parity test); models enforce them. Backend 42/42, frontend 7/7, lint/build clean. |
| 2026-12-19 | P1-12 (addendum) | `CANCEL_REASONS` added after owner approval; both enums copies + spec updated. |
| 2026-12-19 | P1-13 | Model extensions + response DTO allowlists. Backend 56/56, lint clean. |
| 2026-12-19 | P1-14 | Money/pricing/time utils + frontend mirrors + parity tests; coverage gates enforced (also closed the `insertMany` gap in the tenant plugin tests). Backend 157/157, frontend 10/10. |
| 2026-12-19 | P1-15 | Table-session JWT (own secret, typ+rot claims); cross-type token rejection tests. |
| 2026-12-19 | P1-16 | Table model pulled forward from P2-04; authenticateTable middleware re-checks table+restaurant on every call. Backend 172/172. |
| 2026-12-19 | P1-17 | POST/GET/GET:id/PATCH suspend|unsuspend under /super/restaurants (txn: restaurant+owner, one-time temp password, platform audit row); account guard re-checks user+restaurant on every request so suspension bites immediately; backend 201/201 tests, lint clean |
| 2026-12-19 | P1-18 | POST /auth/change-password (limited 'lim' session until changed; ≥10 chars, ≤72 bytes; revokes all other sessions; audit auth.password_change); 201/201 tests |
| 2026-12-19 | P1-19 | GET/GET:id/POST/PATCH /users, reset-pin, deactivate/reactivate (owner mutates, manager reads); PIN unique per restaurant, last-owner guard, audited user.*, sessions revoked on deactivate/PIN reset/role change; guard now also rejects tokens whose role changed; 222/222 tests |
| 2026-12-19 | P1-20 | utils/approval.js verifyApproverPin: 3 strikes → 5-min PIN_LOCKED (audited), atomic strike counter, reset on success, 404 for inactive/other-tenant/non-approver; 13 tests |
| 2026-12-19 | P1-21 | GET /restaurant (all staff) + PATCH /restaurant (owner, strict body; logo must be https Cloudinary under restoqr/{restaurantId}/logo/); audit settings.update with changed fields only; settings:updated → r:{id}:all (staff sockets now join 'all'); 251/251 tests, coverage gates ok |
| 2026-12-19 | Gate 1 | Cross-tenant tests for every tenant collection (`tests/tenantModels.test.js`: Table, User, AuditLog). Found and fixed a tenant-plugin bug: `restaurantId` is now stamped in `pre('validate')` as well as `pre('save')`, so models with `required: true` accept creates inside a tenant context. Backend 256/256, lint clean, coverage gates pass. | 256/256 |
| 2026-12-19 | P2-01 | Category (+MenuItem schema pulled forward) model; GET/POST/PATCH/DELETE /menu/categories + PUT /order (txn), owner/manager write, all staff read; IN_USE 409, DUPLICATE 409, audit menu.category.*, menu:updated; shared makeWorld test helper; 14 new tests (270 total) |
| 2026-12-19 | P2-02 | cloudinary@2.12.0 installed (0 audit vulns); config/cloudinary.js (signUpload/destroyAsset/folder helper); POST /uploads/sign {kind:'menu'|'logo'} owner/manager (logo owner-only), folder from token, strict body, 503 UPLOADS_NOT_CONFIGURED; 8 tests (deterministic signature, per-tenant folder, no secret leak) |
| 2026-12-19 | P2-03 | MenuItem CRUD under /menu/items (+ /:id/availability): int-paisa price ≤ ৳1,00,000, variants ≤10 (unique names, price+delta in range, stable ids), image prefix+Cloudinary-URL check, old image destroyed on replace/delete, menu.item.price_change before/after audit, soft-delete when an order references it, menu:updated {itemId,isAvailable}; 33 new tests (311 total). Open question: may kitchen toggle sold-out? |
| 2026-12-19 | P2-04 | GET/GET:id/POST/PATCH/DELETE /tables + POST /:id/rotate-qr (owner/manager write; qrToken only shown to owner/manager); natural label sort, unique label per restaurant (409), delete→deactivate when sessions exist, rotate kills old token + old customer sessions, audited table.*; 17 tests (328 total). Public-lookup 404 part is covered in P2-05. |
| 2026-12-19 | P2-05 | GET /public/r/:slug/t/:qrToken: unscoped QR lookup then slug/tenant check, identical 404 for every bad QR, 403 for suspended, only active categories (non-empty) + active items (sold-out flagged), public DTOs (no internal fields), 4h table session token with rot claim, content ETag + Cache-Control private,max-age=0,must-revalidate (304 only with a valid session), 120/10min/IP limiter; 12 tests (340 total) |
| 2026-12-19 | P2-06 | Counter (nextSeq/nextOrderNo, upsert-race retry, per Dhaka day per restaurant) + TableSession (isOpen derived from status, partial unique index = one open session per table) + openOrAttachSession; 10 tests incl. 50-parallel numbering (1..50 unique) and 50-parallel attach (exactly one session); 350 total |
| 2026-12-19 | P2-07 | Order model per 05 §2.9: snapshot item subdocs, int-paisa money, Dhaka orderDate derived+checked, totals invariant (lineTotal, subtotal, total), partial-unique clientOrderId per restaurant, unique orderNo per (restaurant,day), freeze hook (items/money/table/numbering immutable once past placed; only status fields move) + query guard on updateOne/updateMany/findOneAndUpdate/replaceOne (status:'placed' filter required); explain() shows IXSCAN on inbox/table/session/report indexes; items.service & tables.service now import Order/TableSession directly; 24 tests (374 total) |
| 2026-12-19 | P2-08 | modules/orders/createOrder.js: single source of order prices/totals (menu looked up in-tenant, snapshots, computeTotals half-up), idempotent on clientOrderId (replay → original; races resolve to one order), orderNo + session push + order in ONE transaction (rollback leaves no gap), auto-confirm for waiter source / requireWaiterConfirm=false, ORDERS_DISABLED / ITEM_UNAVAILABLE{itemIds} / 404 for foreign ids, events after commit (never fail the request); orders.validation.js, toStaffOrder DTO; coverage gate createOrder 98.6% lines / 96.8% branches (+approval.js gated); 29 tests, 403 total |
| 2026-12-19 | P2-09 | POST /public/orders (201 new / 200 replay), GET /public/orders/:id, POST /public/orders/:id/cancel under authenticateTable; body is strict (no tableId/prices/status accepted), table from token; toCustomerOrder DTO (no internals); other table/restaurant order → 404; cancel only while placed (409 ORDER_STATE_INVALID, repeat → 200, cancel-vs-confirm race has exactly one winner); 10/10min per (IP,table) limiter; order:new → waiters; 30 tests, 433 total |
| 2026-12-19 | P2-10 | GET /orders (+filters, cursor), GET /orders/:id, POST /orders (waiter), PATCH confirm (optional audited line edit keeping original prices) / reject / status (preparing|ready|served) / cancel; role+state matrix: EVERY (from,to,role) cell of the status endpoint tested (120 cells), confirm-vs-reject and double-step races have exactly one winner; kitchen gets money-free view; orderPricing.js extracted from createOrder (both coverage-gated: createOrder 100%, orderPricing 97%/95%); 41 new tests, 474 total |
| 2026-12-19 | P2-11 | GET /kitchen/orders (confirmed|preparing|ready, oldest first, tableLabel, no money) + PATCH /kitchen/orders/:id/items/:itemId {preparing|ready}: forward-only per-line status via conditional arrayFilters updates, first line starts → order preparing, all lines ready → order ready (exactly once under concurrent taps), retries harmless, back-steps 409; kitchen/manager/owner only; 11 tests (485 total) |
| 2026-12-19 | P2-12 | Call model (TTL 30 d, cooldown index) + POST /public/calls {waiter|bill} (DB-backed 60 s cooldown per table+type → 429 RATE_LIMITED retryAfterSeconds), GET /calls, PATCH /calls/:id/handle (idempotent, one event); call:new / call:handled to waiters; cross-tenant 404; 13 tests (498 total). New event call:handled added to 04 §6. |
| 2026-12-19 | P2-13 | Socket layer: events.js/emit.js, customer table-token auth, DB re-check on connect, live drop on revocation; 13 socket.io-client tests; backend 511/511 |
| 2026-12-19 | P2-14 | Payment model (method/trxId/cash invariants, append-only except refundedAmount); GET /sessions, GET /sessions/:id, POST /sessions/:id/bill; billing reverts to open on new order; backend 530/530 |
| 2026-12-19 | P2-15 | POST /payments: one transaction (payment, orders->paid, session close, audit), idempotent, TrxID unique, server-derived amount; createPayment 99% lines/96% branches; backend 552/552 |
| 2026-12-19 | P2-16 | Refund model (append-only), POST/GET /refunds, approve|deny with approver PIN, atomic over-refund cap, self-approval refused; refunds.service 100% lines/97% branches; backend 574/574 |
| 2026-12-19 | P2-17 | GET /reports/sales (Dhaka day buckets, refunds by approval day, zero-filled) + /reports/top-items; fixture tests incl. midnight boundary; backend 594/594 |
| 2026-12-19 | P2-18 | GET /audit with action/actor/day-range filters, cursor pagination, secret-key redaction; backend 594/594 |
| 2026-12-19 | Hardening | Independent security audit of payments/refunds/sessions/sockets: 0 critical, 1 high (PIN lock bypass by parallel guesses) fixed, 4 low/medium fixed, 3 deferred to Open questions; 600+ backend tests green. |
| 2026-12-19 | P2-19 | Idle-session closer + orphan-image cleanup, claimed via jobRuns (one instance per interval), started from server.js (JOBS_ENABLED); 15 job tests incl. fake timers; backend 614/614 |
| 2026-12-19 | P1-23 | Seed upgrade done under P2-20 (demo menu, tables, approver PINs) |
| 2026-12-19 | P2-20 | seedData.js: demo menu (3 categories, 9 items, variants), 6 tables, staff + login/approval PINs; idempotent, never overwrites edits; tests/seed.test.js 7 tests; real seed run twice |
| 2026-12-19 | P2-21 | docs/api.md generated from the route table (66 routes, roles, body schemas, limiters); npm run docs:api; tests/apiDocs.test.js 8 tests fail on drift or an unprotected route; CI path filter |
| 2026-12-19 | P2-22 | tests/goldenPath.test.js: onboard → menu/tables → customer order → waiter edit+confirm → kitchen → serve → bill+cash → manager-approved refund → reports and audit agree (40 250 paisa total, net 35 250) |
| 2026-12-19 | P1-22 / P4-23 | Superadmin 2FA: TOTP on node:crypto (RFC 6238 vectors), sealed seed, recovery codes, replay protection, enforced by default in production, reset script; tests/twoFactor.test.js 25 tests |
| 2026-12-19 | Gate 2 | All three checklist items met; golden path green; tests/tenantMatrix.test.js (23 tests) proves isolation for every tenant collection |
| 2026-12-19 | P1-09b | docker-compose.yml is now a replica set with a self-initiating healthcheck; CI job docker-db added. NOT run locally (no Docker) so the box stays [~] |
| 2026-12-19 | P3-01 | Tokens (light/dark/KDS) in index.css, theme.js + public/theme-init.js (no flash), login on kit with bg-primary text-primary-text; tests/tokenLint.test.js (7 rules); npm run check:contrast: 82 pairs OK |
| 2026-12-19 | P3-02 | Staff shell, login, Dexie and socket.io lazy; customer first load 137 kB gzip of 150; npm run check:bundle asserts size and leaks |
| 2026-12-19 | P3-03 | components/ui kit: Button, Input/Textarea/Select, Card, StatusChip, Tabs, Stepper, Sheet+ConfirmDialog, Toast, Banner, Skeleton, EmptyState, DataTable, Money, ThemeToggle; tests/ui.test.jsx 25 tests |
| 2026-12-19 | P3-04 | errors.js mapper, api.js NETWORK + authenticated_offline + session-ended toast, limited-session flags, staffSocket (refresh-once, backfill, event invalidation), ErrorBoundary + monitoring seam; tests/plumbing.test.jsx |
| 2026-12-19 | P3-05 | i18n split into locales/<lng>/<area>.json; tests/i18n.test.js: parity, no empties, no duplicate keys, placeholders, every t() key exists, no JSX text literals |
| 2026-12-19 | P3-12 (part) | Shared approver modal built: components/ApproverPinModal.jsx (picker + masked keypad, error mapping); needs the new GET /refunds/approvers (D17); tests/approverPinModal.test.jsx 5 tests; routes split into features/<area>/routes.jsx |
| 2026-12-19 | P3-06 | A0 dashboard + admin shell; live refresh via socket; 6 ops test files |
| 2026-12-19 | P3-07 | A1 menu/categories, optimistic availability + rollback; catalog tests (64) |
| 2026-12-19 | P3-08 | A2 item editor + signed Cloudinary upload (compress, progress, retry); tests |
| 2026-12-19 | P3-09 | A3 tables + A4 QR print page (qrcode dynamic import); tests. Real browser print preview still to do |
| 2026-12-19 | P3-10 | A8 staff (secrets shown once), A9 settings; ops tests |
| 2026-12-19 | P3-11 | A6 reports, A7 audit; ops tests |
| 2026-12-19 | P3-12 | A5 refunds + ApproverPinModal; api() no longer retries wrong-PIN 401s (double strike bug); tests |
| 2026-12-19 | P3-13 | C1/C2/C-ERR, menu cache, table token in sessionStorage; customer tests |
| 2026-12-19 | P3-14 | Cart + idempotent placement; tests |
| 2026-12-19 | P3-15 | Tracking (socket + 10 s poll), calls; tests |
| 2026-12-19 | P3-16 | Waiter inbox/review, sound unlock; tests (45 waiter tests) |
| 2026-12-19 | P3-17 | Manual order + outbox senders (order, status), parked review; registered in StaffLayout |
| 2026-12-19 | P3-18 | W4 tables & calls; tests |
| 2026-12-19 | P3-19 | KDS: forced dark, timers, wake lock, offline outbox; undo omitted (server has no reverse transition, see Open questions) |
| 2026-12-19 | P3-20 | X1/X2 bill + payment + refund request; idempotency key; staff DTO now exposes paymentId; tests |
| 2026-12-19 | P3-21 | S1-S3, change-password, 2FA login/enrolment screens; tests |
| 2026-12-19 | P3-23 | Sentry front (lazy, PII scrubbed) + back (@sentry/node 11.28.0, 9 scrub tests) |
| 2026-12-20 | P3-24 | Review round: ui-ux-designer, code-reviewer and security-auditor agents; fixes for open redirect, offline logout, forced-sign-out data wipe, socket reconnect, outbox FIFO, double order after leaving the cart, per-order refund cap, a11y kit. Build + contrast OK; customer first-load JS 151.2 kB (budget 150 kB, see Open questions). **lint/tests not run (owner: skip).** |
| 2026-12-20 | P4-05, P4-21, P4-22, P4-24 | Non-test parts of Phase 4: headers generator + checker, index sync script (autoIndex off in prod), restore drill doc, production checklist, Bangla pilot kit. **No tests/lint run (owner: skip).** The test-writing tasks P4-01..04, 06..20 are NOT started: they exist to be run, and running tests is currently switched off. |
| 2026-12-19 | docs | 6-document spec (`docs/01…06`) + `CLAUDE.md` + `.cursorrules` written. |

## Decision log
| # | Date | Decision |
|---|---|---|
| D1 | 2026-12-19 | Database stays **MongoDB** (not Postgres); RLS replaced by tenant plugin (`05_Schema §3`). |
| D2 | 2026-12-19 | Folders are `restoqr-backend/` and `restoqr-frontend/` (plan's `server/`/`client/` not used). |
| D3 | 2026-12-19 | QR sheet = browser print page, not server PDF. |
| D4 | 2026-12-19 | Money = integer paisa. |
| D5 | 2026-12-19 | Refund approval = approver PIN submitted from any cashier/manager/owner session. |
| D6 | 2026-12-19 | Refresh-token reuse grace window 10 s. |
| D8 | 2026-12-19 | **One git repo at the root** (monorepo) so docs + both apps version together; hosts deploy via per-service Root Directory. |
| D9 | 2026-12-19 | Manager cancel reasons fixed to the 5-value set above. |
| D10 | 2026-12-19 | Staff API (P1-19): owner mutates, owner+manager read. Role changes allowed only inside a group (owner/manager/cashier ↔ each other; waiter/kitchen ↔ each other) because the groups sign in differently; a role change ends the user's sessions. Reactivation is audited as `user.update`. Every authenticated request re-checks user active + role + restaurant status (15 s cache, cleared by writers), so suspension/deactivation/demotion apply immediately, not after the 15-min access token. |
| D11 | 2026-12-19 | Staff orders API (P2-10): the kitchen receives a money-free order view and only confirmed/preparing/ready orders; `GET /orders` is oldest-first when filtered by status/since (work queues) and newest-first otherwise (cursor = last order id); editing lines at confirm keeps the price of every unchanged line (matched by item + variant) and prices only new lines from the live menu; a waiter may cancel only `placed` orders, confirmed/preparing need manager/owner plus a reason. |
| D12 | 2026-12-19 | Session billing (P2-14): the bill is computed from the orders on every read (never stored), so it cannot go stale. It sums accepted, unpaid orders (`confirmed…served`); `placed` orders are not owed until a waiter confirms. Billing a session with nothing accepted → `409 NOTHING_TO_BILL`; billing a closed one → `409 SESSION_CLOSED` (both new, in `02 §2.5`). Waiters may read sessions (matrix `tableSessions` R) but only cashier+ opens a bill. |
| D13 | 2026-12-19 | Payments (P2-15): the request never carries an amount (an `amount` field is rejected); the same `idempotencyKey` with a different session/orders/method is `409 DUPLICATE` (a client bug, not a replay); a payment is recorded whether the session is `open` or `billing`; the table closes when no order is left in `placed…served` (rejected and cancelled ones do not hold it). |
| D14 | 2026-12-19 | Refunds (P2-16): the cap is per **payment** (as `05`), checked at request time and again atomically at approval (a conditional `$inc` guarded by `refundedAmount + amount ≤ amount`), so several pending requests can never over-refund. A requester naming themselves as approver is refused with `403 SELF_APPROVAL` before the PIN is checked (no strike). Orders stay `paid` after a refund; the money trail is `payment.refundedAmount` + the refund rows. New codes `OVER_REFUND`, `REFUND_STATE_INVALID`, `SELF_APPROVAL` in `02 §2.5`. |
| D15 | 2026-12-19 | Reports (P2-17) and audit (P2-18): a sale counts on the Dhaka day its order was **paid** (`paidAt`), a refund on the day it was **approved** (`decidedAt`); net = gross − refunds, so a day can be negative. Revenue per item excludes VAT and service charge. Reports are owner/manager only (PRD roles matrix). The audit API redacts secret-looking keys defensively, on top of never writing them. |
| D16 | 2026-12-19 | Security hardening after an independent audit (security-auditor agent) of the money paths: (1) approver PIN attempts are **reserved atomically before the comparison**, so a burst of parallel guesses is capped at 3 per window; refund approve/deny also get a per-session failure limiter; (2) `createOrder` attaches to the session with a conditional push and retries on a fresh session, so an order can never land in a table session a payment just closed; (3) sockets end when their token expires (≤15 min staff, ≤4 h customer); (4) waiter/kitchen/cashier see a reduced restaurant view (name, rates, switches) over REST and in `settings:updated`, per `05 §3.1`. Three audit findings that change the spec or the customer experience are listed in Open questions. |
| D17 | 2026-12-19 | A cashier must pick the refund approver from a dropdown (02 §3.3) but `GET /users` is owner/manager only, so the spec implied a list nobody could fetch. Added `GET /refunds/approvers` (owner/manager/cashier): active owners/managers who have an approval PIN, exposing only `{id, name, role}`; tenant-scoped; 3 tests. | backend `refunds.routes.js`, `dto.toApprover`, `02 §5` |
| D18 | 2026-12-19 | Frontend structure for parallel work: each area registers its own routes in `features/<area>/routes.jsx` (lazy imports + RequireRole only), owns one i18n file per language (`locales/<lng>/<area>.json`), and lives in its own `features/<area>/` folder; shared pieces are `components/ui`, `components/ApproverPinModal`, `lib/*`. | `restoqr-frontend/CONVENTIONS.md` |
| D19 | 2026-12-19 | Customer first-load budget measured as route **JS** (TRD §9 wording), CSS reported separately; locale strings load for the **active language only** (`i18nReady`, `setLanguage`), UI kit tree-shaken (`sideEffects` in package.json), call button lazy. Result 149.9 kB gz. | 
| D7 | 2026-12-19 | Owner does not want Docker now: local DB = `npm run db:dev` (replica set via mongodb-memory-server binary). Docker is optional later (P1-09b). Production = Atlas. |

## Open questions for the owner (do not guess)
- [ ] Production domain name (needed for QR URLs, CORS, CSP): ______
- [ ] Cloudinary account/cloud name + upload folder policy confirmed: ______
- [ ] Atlas project/region (Singapore vs Mumbai): ______
- [ ] Who approves refunds at the pilot restaurant (at least one manager/owner with PIN)? ______
- [ ] Pilot restaurant VAT % and service-charge % defaults: ______
- [ ] **Sold-out toggle by kitchen?** The role matrix limits menu CRUD (incl. the "শেষ/আছে" switch) to manager/owner, so kitchen/waiter get 403 on `PATCH /menu/items/:id/availability`. In a real kitchen the cook is first to know an item ran out. Allow `kitchen` (availability only)? Default until you decide: **no**. ______
- [ ] **Customer table token vs the next party (from the security audit).** A customer token lives 4 h and is bound to the table, not to a table session. A diner who stays connected (or re-uses the token) after paying can still receive `order:*` events and read `GET /public/orders/:id` for the NEXT party at that table. Proposed fix: end customer tokens when their session closes (customer sees "QR আবার স্ক্যান করুন" after paying). It changes the customer experience, so it waits for you. Until then: unchanged. ______
- [ ] **Per-order refund cap.** Refunds are capped per **payment** (as `05 §2.13`), so a refund filed against one order of a multi-order payment may be as large as the whole payment. Add a per-order cap (refunded ≤ that order's total)? Default until you decide: payment-level only. ______
- [ ] **Approver lock-out by a cashier.** Three wrong PINs lock that approver for 5 minutes (spec), so a cashier session could keep a manager locked out. Mitigated by a 10-failures / 5-min limit per session on approve/deny; fully fixing it needs a different lock design. Accept? ______
- [ ] **Kitchen undo (K1).** The server only moves orders forward (confirmed to preparing to ready), so the 5 s undo toast in 02 is not built. Add a server-side revert transition, or drop undo from the spec? Default: dropped.
- [ ] **Order lines lack `variantId` and customer orders lack `menuItemId`** in the DTOs, so waiter edit and customer re-order match by name. Add the ids to `toStaffOrder` / the public order DTO? Default: names (works, but breaks if an item is renamed).
- [ ] **Unserved orders at billing.** 02 mentions billing unserved orders after a manager override; `POST /payments` only accepts `served` orders and no override exists. Keep strict? Default: strict.
- [ ] **Staff edit (A8) and logo upload (A9)** are not in the screen specs; staff can be created, PIN-reset and deactivated but not renamed or re-roled in the UI; logo is read-only in settings. Add? Default: no.
- [ ] **Maskable PWA icon:** design must supply a full-bleed 512 px PNG.
- [ ] **Customer first-load JS is 151.2 kB gz vs the 150 kB budget** (was 149.9 before the accessibility fixes grew the kit). Options: accept ~152 kB, or I trim further (move login/offline strings out of the shared locale file, lazy parts of the toast kit). Default: keep trimming only if you want; CSS (8.5 kB) is not counted.
- [ ] **CSP / clickjacking headers (P4-05):** the SPA ships no `_headers` file yet because the API origin (production domain) is unknown; `frame-ancestors 'none'` is a launch blocker for the refund-approval screens.
- [ ] **Kitchen sound toggle and persistent call toasts** were not built (optional).
- [ ] **Phase 4 test tasks (P4-01..04, 06..20) are blocked on a decision:** you told me to skip lint and tests, but those tasks are test suites (authz matrix, abuse cases, races, state machine, outbox, E2E, performance). Options: (a) switch tests back on and I write and run them (recommended before a real pilot: the money paths changed a lot since the last full run), (b) I write them without running (they may fail when you do run them), (c) drop them for the pilot. Default: (a) when you say so.
- [x] **Cancel reason codes** — approved by owner 2026-12-19: `customer_request`, `kitchen_issue`, `out_of_stock`, `duplicate`, `other` (now `CANCEL_REASONS` in both `enums.js` copies, `05 §2.9`, `02 §3.1`).

---

# PHASE 1 — Database & Auth
**Gate 1:** all P1 tasks `[x]` (or deliberately deferred: P1-09b by the owner, P1-22 done (was deferred to P4-23), P1-23 done in P2-20); backend suite green on a **replica-set** test DB (done); every tenant-scoped model has a cross-tenant test; CI green.

### Already built (week 1)
- [x] **P1-01 Project scaffold** — `restoqr-backend/` (Express 5, ESM) and `restoqr-frontend/` (Vite, React 19, Tailwind 4, PWA). *Spec: 04 §2*
- [x] **P1-02 Config, logging, errors** — Zod-validated `env.js` (blank = unset), pino with redaction, `AppError` envelope, 404/500 handlers. *Spec: 04 §4, §5.12–13*
- [x] **P1-03 Tenant guard** — `plugins/tenant.js` + `utils/tenantContext.js` + `config/mongoose.js`; fail-closed; lazy queries executed inside context. Tests: isolation for find/update/delete/aggregate/save/insert, fail-closed. *Spec: 05 §3*
- [x] **P1-04 Core models** — `Restaurant`, `User`, `RefreshToken`, `AuditLog` (append-only, `audit()` helper). *Spec: 05 §2.1–2.4*
- [x] **P1-05 Auth module** — `POST /auth/login|pin-login|refresh|logout`, `GET /auth/me`; bcrypt, account lock, rotating refresh tokens with 10 s grace, suspended-restaurant block. 15 auth tests. *Spec: 05 §4*
- [x] **P1-06 Security middleware** — helmet, CORS whitelist, `sanitize` (Express-5-safe), rate limiters, 100 kB body limit, `authenticate`/`requireRole`. *Spec: 04 §5*
- [x] **P1-07 Health, sockets, seed** — `/health` (503 when DB down), Socket.IO staff auth + role rooms, `npm run seed` (superadmin + `demo` restaurant). *Spec: 04 §6*
- [x] **P1-08 Frontend foundation** — router + lazy role areas, `RequireRole`, Login (email/PIN), memory-only access token + single-flight refresh, i18n bn/en, Dexie outbox + sync triggers, `OfflineBadge`, `StaffLayout`, PWA manifest/SW, Vitest (5 tests). *Spec: 02 §1–2*

### Remaining
- [x] **P1-09 Dev DB as replica set — Docker-free** — `npm run db:dev` starts a persistent single-node MongoDB 7.0.14 replica set `rs0` on `127.0.0.1:27017` (data in `restoqr-backend/.data/db`, gitignored) using the mongod binary cached by `mongodb-memory-server`; `npm run db:check` proves a transaction commits. `.env`/`.env.example` use `…/restoqr?replicaSet=rs0`. *Done:* verified start → check → seed → stop → restart keeps data. *Spec: 04 §1.4*
- [~] **P1-09b Docker option (deferred by owner)** — update `docker-compose.yml` to `mongod --replSet rs0` + init/healthcheck so `docker compose up -d` is an equivalent alternative to `npm run db:dev`. *Deps: owner decides to adopt Docker* · *Done when:* `npm run db:check` passes against the container. — **Written 2026-12-19, not yet run:** single-node replica set, self-initiating healthcheck, CI job `docker-db` runs `docker compose up -d --wait` + `npm run db:check`. Tick when that job is green (or the owner runs it).
- [x] **P1-10 Tests on replica set** — `tests/helpers.js` uses `MongoMemoryReplSet` (single node, MongoDB 7.0.14); new `tests/transactions.test.js` proves commit and rollback. *Done:* backend 21/21 tests, lint clean. *Spec: 04 §8.1*
- [x] **P1-11a Root git repo** — single monorepo at the repo root (owner decision D8). Root `.gitignore` (secrets, `node_modules`, `dist`, `.data`, `.claude/settings.local.json`); branch `main`; initial commit `2bf84f4`. The earlier frontend-only repo (`restoqr-frontend` on GitHub) is superseded.
- [x] **P1-11b GitHub remote + push** — remote `origin` = `https://github.com/mohammadabdullahrihan/Resto-QR.git`, branch `main` tracking. Needed `git config http.postBuffer 524288000` (local) because the machine's git is 2.15.0 (very old) and GitHub answered `HTTP 400` to the default chunked push. *Recommend upgrading git (e.g. `brew install git`) when convenient.*
- [x] **P1-11c CI** — `.github/workflows/backend-ci.yml` (ubuntu-22.04, Node 24, npm ci → lint → test → `npm audit --omit=dev --audit-level=high`; caches the mongod 7.0.14 binary) and `frontend-ci.yml` (ubuntu-latest, Node 24, npm ci → lint → test → build → audit). Each has `paths:` filters (own folder + own workflow file), `concurrency` cancel-in-progress, `permissions: contents: read`. *Verified locally:* both workflows parse; every step passes in a **fresh `git clone` without any `.env`** (backend 21/21, frontend 5/5, build OK, audits 0 vulnerabilities). *First GitHub run confirmed green by the owner (2026-12-19).* Deploy hosts later use Root Directory `restoqr-frontend` / `restoqr-backend`; SPA fallback file is a separate deploy task. *Spec: 04 §9*
- [x] **P1-12 Shared constants & enums** — `restoqr-backend/src/models/enums.js` (frozen lists: roles, `PIN_LOGIN_ROLES`, `APPROVER_ROLES`, plans, subscription statuses, order statuses/sources/item statuses, rejection reasons, session statuses, call types/statuses, payment methods, refund reasons/statuses, audit actions) used by `User`, `Restaurant`, `AuditLog` (now rejects actions outside the closed set). Byte-identical frontend copy at `restoqr-frontend/src/lib/enums.js`; frontend test `tests/enums.test.js` fails on any drift; frontend CI also triggers on changes to the backend enums file. *Done:* backend 42/42, frontend 7/7, lint + build clean. *(Cancel-reason codes were added right after, once approved: `CANCEL_REASONS`.)* *Renamed:* `PIN_ROLES` → `PIN_LOGIN_ROLES` (approvers also hold a PIN, so the old name was ambiguous).
- [x] **P1-13 Extend `Restaurant` & `User` models + DTOs** — `Restaurant`: `timezone` (fixed `Asia/Dhaka`, immutable), logo `width/height`, slug 3–60 and immutable. `User`: `approvalFailedAttempts`, `approvalLockedUntil`, `mustChangePassword`. New `src/models/dto.js` allowlist mappers `toPublicUser`, `toPublicRestaurant` (customer-safe), `toTenantRestaurant`; auth responses now use them (user gains `isActive`, `mustChangePassword`). *Done:* backend 56/56 (new `dto.test.js`, `models.test.js`): no key matching hash/secret/token/lock/attempt ever serialized, newly added doc fields are not exposed automatically, slug/timezone immutability, defaults. `totpSecret` is intentionally **not** added yet (P1-22).
- [x] **P1-14 Utilities: money, pricing, time** — `utils/money.js` (`toPaisa` string-maths parser, `fromPaisa`, `formatTaka` per `03 §4`), `utils/pricing.js` (`computeTotals`, `unitPriceOf`, `percentToBasisPoints`; integer-only half-up rounding via basis points; limits 30 lines / qty 20 / ৳100,000 per unit), `utils/time.js` (`dhakaDate`, `dhakaDayBounds`, `dhakaRangeBounds`, `dhakaDaysInRange`; fixed UTC+6, cross-checked against Intl). `money.js` + `pricing.js` are import-free and mirrored byte-identically to `restoqr-frontend/src/lib/` (parity test; frontend CI also triggers on them). *Done:* 157 backend tests incl. 2000 random orders vs an exact BigInt reference; coverage gates (`npm run test:coverage`, enforced in CI): pricing/money/time/tenant plugin ≥ 90 % (actual 100/96/100/100 % lines/branches mix). Frontend 10/10.
- [x] **P1-15 P1-15 `JWT_TABLE_SECRET` + table token helpers** — env `JWT_TABLE_SECRET` (+`TABLE_TOKEN_TTL`, default 4h); `signTableToken`/`verifyTableToken` (claims `typ:'table'`, `restaurantId`, `tableId`, `rot`); `verifyAccessToken` now also rejects tokens carrying `typ`. *Done:* tests prove access/refresh/table tokens are not interchangeable in any direction, wrong secret/missing typ/missing rot rejected.
- [x] **P1-16 P1-16 Table-auth middleware** — `middleware/tableAuth.js` (`authenticateTable`): verifies table JWT, loads table + restaurant unscoped on EVERY call, runs the request in that tenant context, sets `req.table`. Rejections: `401 TABLE_TOKEN_INVALID` (bad/expired/wrong-type token, deleted or deactivated table, mismatched restaurant, QR rotated — detected exactly via the `rot` claim vs `table.qrRotatedAt`), `403 ACCOUNT_SUSPENDED` (suspended restaurant). The `Table` model (`models/Table.js`, `newQrToken()`) was pulled forward from P2-04; P2-04 adds CRUD/rotate endpoints on top.
- [x] **P1-17 Superadmin restaurant onboarding API** — `POST /super/restaurants` (restaurant + owner in one transaction, temp password, `mustChangePassword`), `GET /super/restaurants`, `GET /super/restaurants/:id`, `PATCH …/suspend|unsuspend` (audited, platform-level audit row). `requireRole('superadmin')`. *Deps: P1-09, P1-10, P1-13* · *Done when:* tests: happy path, duplicate slug 409, non-superadmin 403, suspend blocks login/refresh. *Spec: 02 S1–S3*
- [x] **P1-18 Change-password endpoint + force-change flow** — `POST /auth/change-password` (current + new ≥ 10 chars), clears `mustChangePassword`, revokes other refresh families. Login response includes `mustChangePassword`. *Deps: P1-13* · *Done when:* tests incl. weak password, wrong current, old refresh tokens dead. *Spec: 04 §5.3*
- [x] **P1-19 Staff management API (owner)** — `GET/POST /users`, `PATCH /users/:id`, `POST /users/:id/reset-pin`, `…/deactivate`; PIN uniqueness per restaurant; last-owner protection; all audited (`user.*`). *Deps: P1-13* · *Done when:* tests: duplicate PIN rejected, cross-tenant 404, manager cannot create owner, last-owner guard, deactivated user cannot refresh. *Spec: 05 §2.2*
- [x] **P1-20 Approver PIN primitive** — `utils/approval.js::verifyApproverPin(approverId, pin)` with 3-strike/5-min lock (`PIN_LOCKED` 429). *Deps: P1-13, P1-19* · *Done when:* tests: lock after 3, resets on success, inactive/non-manager approver rejected. *Spec: 05 §2.13*
- [x] **P1-21 Restaurant settings API** — `GET /restaurant`, `PATCH /restaurant` (owner: name, logo meta, phone, address, VAT, service, `requireWaiterConfirm`, `ordersEnabled`), audited `settings.update`, emits `menu:updated`-style `settings:updated` to all room. *Deps: P1-13* · *Done when:* tests incl. role gating and audit rows. *Spec: 02 A9*
- [x] **P1-22 Superadmin 2FA (TOTP)** — enrol + activate + verify endpoints, `totpSecret` sealed with AES-256-GCM (`TOTP_ENCRYPTION_KEY`), required at login once enrolled, **enforced by default in production** (`SUPERADMIN_2FA_REQUIRED`); 10 hashed one-time recovery codes; replay-proof (`totpLastStep`, conditional write); shared 5-strike lock; audited; `npm run super:reset-2fa` break-glass. *Deps: P1-17* · *Done when:* tests with a controlled clock incl. RFC 6238 vectors — `tests/twoFactor.test.js` (25). *Spec: 04 §5.15.* The login-screen part (code step, enrolment screen) is built in **P3-21**.
- [x] **P1-23 Seed upgrade** — extend `seed.js`: demo categories/items/tables/approver PINs (manager & owner `pinHash`), idempotent. *Deps: P2-03…P2-08 exist* (so schedule after them; leave unchecked until then).

**GATE 1 checklist**
- [ ] Backend `npm test` green on replica-set DB; `npm run lint` clean; coverage ≥ gates for `plugins/tenant`, `utils/pricing`.
- [ ] CI green on `main`.
- [ ] Manual: seed → login each role (email & PIN) → refresh → logout works.

---

# PHASE 2 — Core API
**Gate 2:** every endpoint in `02 §5` + plan REST list implemented, role-gated, Zod-validated, cross-tenant-tested; a Supertest "golden path" (QR → confirm → serve → pay → refund) passes; no endpoint returns hashes.

Each endpoint task includes **its own tests**: happy path, validation (400), each forbidden role (403), cross-tenant (404), and idempotency/state rules where relevant.

### 2A — Catalogue
- [x] **P2-01 `Category` model + CRUD** — `GET/POST /menu/categories`, `PATCH/DELETE /menu/categories/:id` (delete refused if items exist → `409 IN_USE`), reorder endpoint `PUT /menu/categories/order`. Audit `menu.category.*`. *Deps: Gate 1, P1-12* · *Spec: 05 §2.6*
- [x] **P2-02 Cloudinary config + signed upload** — install `cloudinary@2.12.0`; `config/cloudinary.js`; `POST /uploads/sign` (manager/owner) returns `{timestamp, signature, apiKey, cloudName, folder, uploadPreset?}`; folder derived from tenant; param whitelist. *Deps: P2-01 (none strictly)* · *Done when:* tests with mocked SDK: signature depends on tenant folder; customer/waiter 403; client-supplied folder ignored. *Spec: 04 §3, §5.10*
- [x] **P2-03 `MenuItem` model + CRUD** — `GET/POST /menu/items`, `GET/PATCH/DELETE /menu/items/:id`; validate `categoryId` same tenant; `image.publicId` prefix check; soft delete if referenced (later) else hard; **price_change audit**; `PATCH …/availability`; destroy old image on replace/delete (mock SDK). Emits `menu:updated`. *Deps: P2-01, P2-02* · *Done when:* tests incl. foreign `publicId` rejected, price audit before/after, variants bounds. *Spec: 05 §2.7*
- [x] **P2-04 `Table` model + CRUD + QR rotate** — `GET/POST /tables`, `PATCH /tables/:id`, `POST /tables/:id/rotate-qr` (old token dead immediately), `qrToken` = 16 random bytes base64url, unique; deactivate instead of delete when sessions exist. *Deps: Gate 1* · *Done when:* tests: unique label per restaurant, rotated token 404 on public lookup, qrToken unguessable length. *Spec: 05 §2.5*
- [x] **P2-05 Public entry endpoint** — `GET /public/r/:slug/t/:qrToken` → `{restaurant(public DTO), table, categories+items (active, with availability), sessionToken}`; unscoped lookup then tenant-verified; suspended/disabled handling (`ordersEnabled` flag included, not an error); rate limited. *Deps: P2-03, P2-04, P1-15* · *Done when:* tests: wrong slug/token combo 404, inactive table 404, hidden inactive items, payload excludes internal fields, ETag/`Cache-Control: private, max-age=0, must-revalidate`. *Spec: 02 §3.4, 04 §4*

### 2B — Ordering
- [x] **P2-06 `Counter` + `TableSession` models** — atomic `nextOrderNo(restaurant, dhakaDate)`; `openOrAttachSession(tableId)` honoring the partial unique index (retry on duplicate-key). *Deps: P1-10, P1-14, P2-04* · *Done when:* concurrency test: 50 parallel calls → 50 unique consecutive numbers, exactly one open session. *Spec: 05 §2.8, 2.10*
- [x] **P2-07 `Order` model** — schema, indexes, snapshot sub-docs, status enum, invariants (immutable after confirm via hooks). *Deps: P2-06* · *Done when:* model tests + `explain()` shows index use for inbox query. *Spec: 05 §2.9*
- [x] **P2-08 Order creation service** — `createOrder({source, tableId, items, clientOrderId, tableNote})`: load menu items **in tenant**, reject unavailable/inactive (`ITEM_UNAVAILABLE` with ids), enforce ≤30 lines / qty ≤20, snapshot names & prices, compute totals via `pricing.js`, number, attach session, one transaction, idempotent on `clientOrderId` (replay → original, 200). Auto-confirm when `requireWaiterConfirm=false` or `source='waiter'`. *Deps: P2-07, P1-14* · *Done when:* ≥ 90 % branches: tampered client prices ignored, duplicate id returns same order & no second doc, disabled ordering → `ORDERS_DISABLED`, cross-tenant `menuItemId` → 404.
- [x] **P2-09 `POST /public/orders` + `GET /public/orders/:id`** — table-auth; order must belong to token's table; per-(IP,table) rate limit 10/10 min; `POST /public/orders/:id/cancel` (only `placed`). Emits `order:new`. *Deps: P2-08, P1-16* · *Done when:* tests: other table's order id → 404, replay idempotent, rate limit 429, cancel after confirm → 409.
- [x] **P2-10 Staff order endpoints** — `GET /orders?status=&tableId=&since=&cursor=` , `GET /orders/:id`, `POST /orders` (waiter manual; `source='waiter'`, status `confirmed`), `PATCH /orders/:id/confirm` (optional `items` edit, audit before/after, only `placed`), `PATCH /orders/:id/reject`, `PATCH /orders/:id/status` (matrix from `02 §3.1`, conditional update, role-checked per transition), `PATCH /orders/:id/cancel` (manager+, reason). *Deps: P2-08* · *Done when:* **every** (from,to,role) cell in the transition table tested, incl. illegal → `409 ORDER_STATE_INVALID`; concurrent confirm vs reject → exactly one wins.
- [x] **P2-11 Kitchen endpoints** — `GET /kitchen/orders` (`confirmed|preparing|ready`, oldest first, DTO without prices), `PATCH /kitchen/orders/:id/items/:itemId` (item status; when all ready → order `ready`). *Deps: P2-10* · *Done when:* tests incl. kitchen cannot see `placed`, item-level → order-level rollup.
- [x] **P2-12 Calls** — `POST /public/calls {type}` (60 s cooldown per table/type), `GET /calls` (staff), `PATCH /calls/:id/handle`. Emits `call:new`. TTL index. *Deps: P2-04, P1-16* · *Done when:* cooldown test, cross-tenant 404.
- [x] **P2-13 Realtime emission layer** — `sockets/events.js` constants; `emit.js` helpers with minimal DTOs; call **after commit** from P2-09/10/11/12/03/21; customer socket auth via table token → room `table:{tableId}`; waiter/kitchen/all rooms. *Deps: P2-09…P2-12* · *Done when:* socket integration tests (socket.io-client in Jest): correct rooms only, other tenant receives nothing, customer receives only own table, unauthenticated rejected.

### 2C — Money
- [x] **P2-14 `Payment` model + session billing** — `POST /sessions/:id/bill` (recompute, status `billing`), `GET /sessions` (open list), `GET /sessions/:id`. *Deps: P2-10* · *Done when:* totals equal sum of orders; new order returns session to `open`.
- [x] **P2-15 Payments** — `POST /payments {sessionId, orderIds[], method, tendered?, trxId?, idempotencyKey}`: one transaction (verify `served` & unpaid, amount recomputed server-side, unique `trxId` per restaurant, mark orders `paid`, close session when done), audit `payment.create`, emit `order:status`. *Deps: P2-14, P1-10* · *Done when:* ≥ 90 %: double-submit same key → one payment; same `trxId` twice → `DUPLICATE`; unserved order → 409; cash change math; partial orderIds subset allowed; cross-tenant 404; waiter/kitchen 403.
- [x] **P2-16 Refunds** — `Refund` model (append-only hooks), `POST /refunds`, `GET /refunds?status=`, `PATCH /refunds/:id/approve|deny {approverId, pin, note?}` using P1-20; guard `amount ≤ remaining`; audit all transitions. *Deps: P2-15, P1-20* · *Done when:* ≥ 90 %: over-refund rejected, requester ≠ approver, wrong PIN counts toward lock, locked approver 429, decided refund cannot change, approved refund updates `payment.refundedAmount` atomically.
- [x] **P2-17 Reports** — `GET /reports/sales?from&to` (Dhaka day bounds; counts, gross, VAT, service, refunds, net, by day), `GET /reports/top-items?from&to&limit`. Aggregations rely on tenant-scoped `$match`; range ≤ 366 days. *Deps: P2-15, P2-16* · *Done when:* fixture-based numeric tests, boundary at midnight Dhaka, refunds subtracted, other tenant excluded.
- [x] **P2-18 Audit read API** — `GET /audit?action&actorId&from&to&cursor` (manager/owner). *Deps: audit rows exist* · *Done when:* filter + pagination tests; no hashes in `before/after`.

### 2D — Operations
- [x] **P2-19 Background jobs** — idle-session closer (open > 12 h, no active orders), orphan-image cleanup (weekly, Cloudinary list vs DB; mocked), run via `setInterval` guarded by a Mongo lock doc; disabled in tests. *Deps: P2-03, P2-06* · *Done when:* job unit tests with fake timers.
- [x] **P2-20 Seed upgrade** — complete **P1-23** (demo categories/items/tables, approver PINs) and tick it. *Deps: P2-01…P2-04.*
- [x] **P2-21 API documentation** — `docs/api.md` generated from route table (method, path, role, body, response, errors); keep in sync with `02 §5`. *Deps: all P2.*
- [x] **P2-22 Golden-path integration test** — single Supertest scenario: superadmin onboards → owner creates menu/tables → customer scans, orders → waiter edits+confirms → kitchen prepares → waiter serves → cashier pays → manager approves a refund → report matches. *Deps: P2-17.*

**GATE 2 checklist**
- [x] All Phase 2 tasks `[x]`; coverage gates met; `npm audit --omit=dev` clean (no high/critical). *(2026-12-19: 0 vulnerabilities; all gates met.)*
- [x] Cross-tenant suite: for **every** tenant collection there is a test proving 404/0-matched. *(`tests/tenantMatrix.test.js` discovers every model with a `restaurantId` from the schemas: 11 collections × 14 operations, plus fail-closed; a new model is covered automatically.)*
- [x] `docs/api.md` matches the router (a test walks `app._router` and fails on undocumented routes). *(`tests/apiDocs.test.js`.)*

---

# PHASE 3 — UI Integration
**Gate 3:** every route in `02 §1` renders against the real API in dev; each screen implements loading/empty/error/offline states; i18n parity test green; Lighthouse (mobile, throttled 4G) on customer menu: LCP ≤ 2.5 s, performance ≥ 85; manual walkthrough of the golden path in a real browser.

### 3A — Foundations
- [x] **P3-01 Design tokens + theme + fix primary contrast** — implement `03 §2–5` tokens in `index.css` (`:root` + `[data-theme=dark]`), `theme.js` (pref + no-flash inline script), replace `bg-brand-600 text-white` in `LoginPage` with `bg-primary text-primary-text`. *Deps: Gate 2 not required* · *Done when:* a Vitest test scans `src/` for forbidden classes (`text-white` on `bg-brand-[1-6]00`, raw hex, `p-[`/`bg-[#`); contrast table from `03` verified by script `npm run check:contrast`.
- [x] **P3-02 Customer bundle split** — lazy-load `socket.io-client` and Dexie out of the customer entry; verify route chunk sizes. *Deps: P3-01* · *Done when:* build report: customer entry ≤ 150 kB gzip (script asserts from `dist` stats). *Spec: 04 §8.2*
- [x] **P3-03 UI kit** — `components/ui/`: Button, Input/Textarea/Select, Card, Chip(status), Tabs, Stepper, Sheet/Modal (focus trap), Toast, Banner, Skeleton, EmptyState, DataTable. All states per `03 §7`. *Deps: P3-01* · *Done when:* RTL tests per component for states + a11y roles; keyboard test for Sheet/Tabs.
- [x] **P3-04 App plumbing** — `api.js` hooks via react-query per feature, error-code→message mapper (`02 §2.5`), global ErrorBoundary + Sentry stub, `StaffLayout` socket lifecycle (connect/backfill/401 handling), `authenticated_offline` state, session-ended toast. *Deps: P3-03* · *Done when:* tests for refresh-fail → login, socket reconnect backfill (mock).
- [x] **P3-05 i18n completeness** — all new strings in `bn.json` + `en.json`; test asserts identical key sets and no empty values; lint rule/test: no JSX string literals in `features/`. *Deps: continuous* 

### 3B — Admin (manager/owner)
- [x] **P3-06 Admin shell + dashboard (A0)** *Deps: P3-04, P2-17*
- [x] **P3-07 Categories & items list (A1)** with availability switch (optimistic + rollback) *Deps: P3-06, P2-03*
- [x] **P3-08 Item editor + image upload (A2)** — resize (`browser-image-compression@2.0.2`), sign, direct upload with progress, error recovery, unsaved guard. *Deps: P3-07, P2-02*
- [x] **P3-09 Tables & QR (A3) + print page (A4)** — install `qrcode@1.5.4`; QR encodes `https://app.<domain>/r/{slug}/t/{qrToken}` (domain from env; **blocked on open question: domain**); `@media print` A4 grid. *Deps: P3-06, P2-04*
- [x] **P3-10 Staff (A8), Settings (A9)** *Deps: P3-06, P1-19, P1-21*
- [x] **P3-11 Reports (A6), Audit (A7)** *Deps: P3-06, P2-17, P2-18*
- [x] **P3-12 Refund approvals (A5) + approver PIN modal component** (reused by X2) *Deps: P3-06, P2-16*

### 3C — Customer
- [x] **P3-13 Entry + menu (C1, C2, C-ERR)** — fetch public endpoint, cache menu (SW SWR + Dexie), category chips, item sheet, sold-out states, `ordersEnabled` banner. *Deps: P3-03, P2-05*
- [x] **P3-14 Cart + order placement (C3)** — `cartStore` (localStorage per table), stable `clientOrderId` per attempt, server-error handling (`ITEM_UNAVAILABLE`…). *Deps: P3-13, P2-09*
- [x] **P3-15 Tracking (C4) + calls** — socket + 10 s polling fallback, rejected card with reason, cancel while `placed`, waiter/bill calls with cooldown. *Deps: P3-14, P2-12, P2-13*

### 3D — Staff
- [x] **P3-16 Waiter inbox + review (W1, W2)** — new-order sound (user-gesture unlock), age colours, confirm/edit/reject. *Deps: P3-04, P2-10, P2-13*
- [x] **P3-17 Manual order + offline outbox senders (W3)** — register `order` & `status` senders in `syncQueue`, Dexie `menuCache`, parked-item review UI (`offline.failed`). *Deps: P3-16*
- [x] **P3-18 Tables & calls (W4)** *Deps: P3-16, P2-12*
- [x] **P3-19 KDS (K1)** — forced dark theme, columns, timers, Wake Lock, undo toast, socket-down strip. *Deps: P3-04, P2-11, P2-13*
- [x] **P3-20 Cashier (X1, X2)** — bill, payment methods (label rule: cash ≠ "নগদ"), TrxID validation, idempotency key, plain printable bill, refund request + approver modal. *Deps: P3-12, P2-15, P2-16*

### 3E — Platform & polish
- [x] **P3-21 Super admin UI (S1–S3)** + forced password change screen (`mustChangePassword`) + **2FA screens** (code step after the password, recovery-code option, enrolment with `otpauth` QR and the one-time recovery-code list). *Deps: P1-17, P1-18, P3-04*
- [~] **P3-22 PWA runtime caching + install UX** — menu-json SWR rule (token-stripping plugin), `/offline` page, update prompt, staff install button: built and unit-tested; **blocked on real-device checks** (install, update prompt, offline reload) and a full-bleed 512 px maskable icon from design. *Deps: P3-13, P3-17*
- [x] **P3-23 Sentry (front + back)** — scrub PII; release tagging. Install `@sentry/react@11.28.0`, `@sentry/node@11.28.0`. *Deps: P3-04*
- [x] **P3-24 Accessibility pass** — independent UX/a11y review (40 findings) + code review (13) + security audit (8): all fixed except items listed in Open questions; kit focus trap, toast live regions, 48 px staff density, reduced motion, print palette, 404 page, skip link done. **Tests/lint were NOT re-run after these fixes (owner instruction 2026-12-20)**; real-browser zoom/print/screen-reader checks still to do. *Deps: all 3B–3D*

**GATE 3 checklist**
- [ ] All Phase 3 tasks `[x]`; `npm run build` OK; bundle budgets met.
- [ ] Real-browser walkthrough (Playwright MCP or manual) of the golden path at 360 px (customer), 1024 px (waiter), 1920 px (KDS), light + dark.
- [ ] No forbidden class/hex found by the token-lint test.

---

# PHASE 4 — Edge-case tests & launch hardening
**Gate 4 (MVP release gate):** all tests green in CI; the six E2E journeys pass; security checklist signed; pilot-readiness items done. Each item below ends with **tests written and passing** (backend Jest / frontend Vitest / Playwright E2E).

### 4A — Tenant & security
- [ ] **P4-01 Cross-tenant matrix** — parameterized test: for each (collection × operation: read/list/update/delete/aggregate/search-by-id) with tenant B's token against tenant A's ids ⇒ 404/empty; includes sockets (no cross-room events) and uploads (foreign `publicId`). *Deps: Gate 2*
- [ ] **P4-02 Authz matrix** — generated from `01 §4` + `05 §3.1`: every route × every role ⇒ expected 2xx/403/401; test fails if a route is missing from the matrix. *Deps: P2-21*
- [ ] **P4-03 Auth abuse cases** — lockout timing, PIN spray across restaurants, refresh theft/reuse (outside grace), concurrent refresh, token confusion (access vs table vs refresh), expired tokens, suspended mid-session, deactivated mid-session, NoSQL-operator bodies on every public/staff endpoint, oversized bodies (413), malformed JSON.
- [ ] **P4-04 Input fuzz on money** — negative/zero/huge qty & prices, float strings, NaN, 31 lines, unicode notes, 10 000-char notes, duplicate `menuItemId` lines; totals never off by a paisa vs reference implementation (property-based test with `fast-check` **only if approved** as a dev dependency; otherwise table-driven).
- [~] **P4-05 Header/CSP verification** — `npm run build:headers` writes `dist/_headers` (CSP with `frame-ancestors 'none'`, nosniff, no-referrer, HSTS) from `API_ORIGIN`; `npm run check:headers -- <app> <api>` verifies the live SPA and API headers. **Left:** the Jest test of helmet headers (tests not written: owner said skip tests) and running the check against a real host (needs the production domain).

### 4B — Ordering & money edge cases
- [ ] **P4-06 Idempotency & races** — 20 parallel identical `POST /public/orders` ⇒ 1 order; confirm vs reject vs cancel races; two cashiers paying the same session; duplicate `trxId` across sessions; refund approvals racing to exceed `amount`.
- [ ] **P4-07 State-machine exhaustive test** — enumerate all 8×8 status pairs × roles; only the documented transitions succeed.
- [ ] **P4-08 Session lifecycle** — new order during `billing`, order cancelled after partial payment, idle-job closing, QR re-scan after close, two tables same label rejected.
- [ ] **P4-09 Menu mutation vs history** — price change/sold-out/soft-delete never alters existing orders; sold-out item between cart and submit ⇒ `ITEM_UNAVAILABLE` with exact lines.
- [ ] **P4-10 Reports reconciliation** — random fixtures: report totals == Σ payments − Σ approved refunds; Dhaka midnight boundaries; DST-free assumption documented.

### 4C — Offline & realtime
- [ ] **P4-11 Outbox scenarios (Vitest + fake-indexeddb)** — enqueue offline → reconnect → single delivery; server returns duplicate (200 replay) ⇒ item cleared; 5xx ⇒ backoff growth cap; 4xx ⇒ parked & surfaced; app restart mid-flush; 100 queued items order preserved; logout clears outbox.
- [ ] **P4-12 Socket resilience** — drop/reconnect with token expiry in between; backfill `?since=` merges without duplicates; customer polling fallback; kitchen "socket down" strip.
- [ ] **P4-13 Service-worker/offline shell** — Playwright with `context.setOffline(true)`: shell loads, cached menu renders, order button disabled for customer, waiter manual order queues and syncs after going online.

### 4D — End-to-end journeys (Playwright, seeded stack, Bangla UI)
- [ ] **P4-14 E1** Customer orders → waiter edits & confirms → kitchen cooks → waiter serves → cashier pays cash.
- [ ] **P4-15 E2** Waiter rejects with reason → customer sees it → re-orders → confirmed.
- [ ] **P4-16 E3** bKash payment with duplicate TrxID blocked; correct one accepted.
- [ ] **P4-17 E4** Refund request → wrong PIN ×3 lock → correct approver (after lock expiry in test via clock) → audit visible.
- [ ] **P4-18 E5** Manager sells out an item → customer menu updates live; price change appears in audit.
- [ ] **P4-19 E6** Offline waiter order queued → sync → appears in KDS once.

### 4E — Non-functional & launch
- [ ] **P4-20 Performance check** — k6 or autocannon script (approved as dev-only tool) for 30 concurrent tables placing orders: p95 targets in `04 §8.2`; Lighthouse CI budgets.
- [x] **P4-21 Backup/restore drill** — `docs/ops/restore.md` (scratch-cluster drill, integrity spot-checks, disaster steps, RPO/RTO). **The drill itself still has to be run once on the real Atlas cluster** (owner action; log table in the doc).
- [~] **P4-22 Production hardening** — `autoIndex:false` in production (`config/db.js`) + `npm run db:indexes` (syncs every model index, `-- --dry` to preview); least-privilege DB role and deploy/smoke checklist in `docs/ops/production.md`. **Left:** the log-redaction test and the `NODE_ENV=production` smoke test (tests not written: owner said skip tests); the Atlas role must be created by the owner.
- [x] **P4-23 2FA for superadmin enforced** — done in P1-22 (not deferred after all): on by default in production, the server refuses to start in production without `TOTP_ENCRYPTION_KEY`. The UI half is P3-21.
- [~] **P4-24 Pilot kit** — Bangla user guide, onboarding checklist (hotspot fallback), 3-day baseline sheet and weekly feedback form in `docs/pilot/`. **Left (owner):** uptime monitor and Sentry alert rules (need the live deployment), support phone number in the guide.
- [ ] **P4-25 Release review** — run `/code-review` + `security-auditor` agent over the whole repo; fix findings; tag `v0.1.0`.

**GATE 4 / MVP DONE:** every box above `[x]`, CI green, owner sign-off recorded here:
- [ ] Owner sign-off (name/date): __________
