# 02 — App Flow (screens, routes, state machines)

> Status: **LOCKED for MVP**. Every screen an agent may build is listed here. A screen/route/button not in this file does not exist.
> Conventions: `bn` strings live in `src/i18n/bn.json` (keys shown as `ns.key`). All server errors are `{ error: { code, message, details? } }`. Role names: `customer | waiter | kitchen | cashier | manager | owner | superadmin`.

---

## 1. Route map

`✔B` = already built in week 1. Others are planned (see `06_Plan.md`).

| Route | Role (guard) | Screen | Lazy chunk | Status |
|---|---|---|---|---|
| `/` | any | Signed in → role home. Installed PWA (standalone) signed out → `/login`. Otherwise the public **Home** (H1) | `marketing` | ✔B |
| `/login` | anonymous | Login (tabs: email, PIN) | no | ✔B |
| `/r/:slug/t/:token` | customer (table token) | **C1** Menu | `customer` | stub |
| `/r/:slug/t/:token/cart` | customer | **C3** Cart & confirm | `customer` | todo |
| `/r/:slug/t/:token/order/:orderId` | customer | **C4** Order tracking | `customer` | todo |
| `/staff/waiter` | waiter, manager, owner | **W1** Order inbox | `waiter` | stub |
| `/staff/waiter/orders/:id` | waiter, manager, owner | **W2** Order review | `waiter` | todo |
| `/staff/waiter/new` | waiter, manager, owner | **W3** Manual order | `waiter` | todo |
| `/staff/waiter/tables` | waiter, manager, owner | **W4** Tables & calls | `waiter` | todo |
| `/staff/kitchen` | kitchen, manager, owner | **K1** KDS board | `kitchen` | stub |
| `/staff/cashier` | cashier, manager, owner | **X1** Open tables | `cashier` | stub |
| `/staff/cashier/sessions/:id` | cashier, manager, owner | **X2** Bill & pay | `cashier` | todo |
| `/admin` | manager, owner | **A0** Dashboard (today's numbers) | `admin` | stub |
| `/admin/menu` | manager, owner | **A1** Categories & items | `admin` | todo |
| `/admin/menu/items/:id` | manager, owner | **A2** Item editor | `admin` | todo |
| `/admin/tables` | manager, owner | **A3** Tables & QR | `admin` | todo |
| `/admin/tables/print` | manager, owner | **A4** Printable QR sheet | `admin` | todo |
| `/admin/refunds` | manager, owner | **A5** Refund approvals | `admin` | todo |
| `/admin/reports` | manager, owner | **A6** Sales report | `admin` | todo |
| `/admin/audit` | manager, owner | **A7** Audit log (read-only) | `admin` | todo |
| `/admin/staff` | owner | **A8** Staff | `admin` | todo |
| `/admin/settings` | owner | **A9** Restaurant settings | `admin` | todo |
| `/super` | superadmin | **S1** Restaurants list | `super` | stub |
| `/super/restaurants/new` | superadmin | **S2** Onboard restaurant | `super` | todo |
| `/super/restaurants/:id[/:tab]` | superadmin | **S3** Restaurant detail (suspend/unsuspend) and read-only look inside: overview, menu, tables, staff, refunds, reports, audit | `super`, `ops`, `catalog` | todo |
| `/super/inquiries` | superadmin | **S4** Inquiries (contact-form inbox, D43) | `super` | todo |
| `*` | any | 404 (`pages.notFound`) | no | ✔B |

Guard behaviour (`RequireRole`, ✔B): `status=loading` → "লোড হচ্ছে…"; no user → `/login` with `state.from`; wrong role → redirect to that role's home (`HOME_BY_ROLE`). After login → `state.from` if present else role home.
Role homes: waiter `/staff/waiter`, kitchen `/staff/kitchen`, cashier `/staff/cashier`, manager|owner `/admin`, superadmin `/super`.

---

## 2. Global behaviours (apply to every screen)

### 2.1 Session bootstrap (staff)
```mermaid
stateDiagram-v2
  [*] --> loading: app mount
  loading --> authenticated: POST /auth/refresh 200
  loading --> anonymous: refresh 401 / network ok
  loading --> authenticated_offline: refresh fails + network down + cached user (staff shell only)
  authenticated --> authenticated: access token 15 min → silent refresh on 401 (single-flight)
  authenticated --> anonymous: refresh REUSED/INVALID, logout, account disabled/suspended
  anonymous --> authenticated: login / pin-login 200
```
- `authenticated_offline` (**to build**): if refresh fails with a *network* error (not 401) the app keeps the last in-memory user and shows the offline badge; outbox keeps queueing; API calls fail fast with `NETWORK`. It never invents a token.
- Access token is **memory only**. Reload restores via httpOnly cookie.

### 2.2 Connectivity & outbox (staff apps)
```mermaid
stateDiagram-v2
  [*] --> Online
  Online --> Offline: window 'offline' / fetch network error
  Offline --> Syncing: 'online' | tab visible | 30 s timer
  Online --> Syncing: item enqueued
  Syncing --> Online: outbox empty
  Syncing --> Offline: send fails (network)
  Syncing --> Backoff: send fails (5xx) → 2^n s (cap 5 min)
  Backoff --> Syncing: timer
  Syncing --> Failed: 4xx permanent (validation) → item parked, red badge, user must fix/discard
```
Badge copy (always visible in `StaffLayout` header): `offline.offline`, `offline.pending_one|other`. A parked (Failed) item shows `offline.failed` with **Review** / **Discard** buttons (to build).

### 2.3 Realtime socket (staff)
- Connect on staff layout mount with `auth: cb => cb({ token: <current access token> })`.
- On `connect_error: UNAUTHORIZED` → force `refreshSession()` once, reconnect; if still failing → sign out.
- On every (re)connect: `GET /orders?since=<lastSeenAt>` to backfill missed events, then merge.
- Rooms (server-assigned): `r:{restaurantId}:waiters`, `r:{restaurantId}:kitchen`; customer joins `r:{restaurantId}:table:{tableId}` using the **table token**.

### 2.4 Standard states every data screen must implement
| State | Rule |
|---|---|
| Loading | Skeleton of the final layout (no spinner-only pages). Never block cached content. |
| Empty | Icon + one-line Bangla explanation + the **one** next action (e.g. "মেনুতে আইটেম যোগ করুন"). |
| Error (recoverable) | Inline banner with `Retry`; keep stale data visible if any. |
| Error (fatal) | Full-page card: message, `Retry`, `Home`. Log to Sentry. |
| Offline | Badge + disable actions that require the server (billing, refunds, menu edit); queue-able actions (waiter order) stay enabled. |
| Forbidden / 404 | Redirect to role home (staff) or friendly card (customer). Never reveal whether a resource exists in another tenant. |

### 2.5 Error code → UX mapping
| Code | HTTP | UX |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Field-level messages from `details[].path`; form stays filled |
| `UNAUTHORIZED` / `TOKEN_INVALID` | 401 | Silent refresh once; on failure → `/login` |
| `INVALID_CREDENTIALS` | 401 | "ইমেইল/পাসওয়ার্ড বা পিন ভুল" (same text for unknown user) |
| `ACCOUNT_LOCKED` | 401 | Locked banner; disable submit for 5 min (no countdown required) |
| `REFRESH_INVALID` / `REFRESH_REUSED` | 401 | Sign out → `/login` with toast `auth.sessionEnded` |
| `ACCOUNT_SUSPENDED` | 403 | Full-page "অ্যাকাউন্ট স্থগিত" + contact line |
| `TABLE_TOKEN_INVALID` | 401 | Customer: C-ERR card "QR আবার স্ক্যান করুন" (token expired, table deactivated, QR regenerated, or — **writes only** (place order, cancel, call a waiter) — the table was closed/paid since the QR was scanned: the token is then read-only and a new scan returns a fresh one) |
| `ROLE_FORBIDDEN` / `NO_TENANT` | 403 | Redirect to role home |
| `SESSION_FULL` | 409 | Customer: toast "এই টেবিলে অনেক অর্ডার হয়ে গেছে, ওয়েটারকে বলুন" (a session holds at most 200 orders) |
| `QUEUE_TIMEOUT` | 503 | Rare: an order transaction of the same restaurant hung for 20 s and this request gave up its place. Generic "server busy, try again"; the order is idempotent, so a retry is safe |
| `UPLOADS_NOT_CONFIGURED` | 503 | Image picker shows "ছবি আপলোড এখন চালু নেই"; item can still be saved without an image |
| `IN_USE` | 409 | Toast: "এই ক্যাটাগরিতে আইটেম আছে — আগে সরান বা নিষ্ক্রিয় করুন" (category with items cannot be deleted) |
| `PIN_IN_USE` | 409 | Inline error on the PIN field: "এই পিন অন্য একজন ব্যবহার করছেন" |
| `LAST_OWNER` | 409 | Toast: a restaurant must keep at least one active owner |
| `PASSWORD_CHANGE_REQUIRED` | 403 | Redirect to the forced "পাসওয়ার্ড পরিবর্তন" screen (limited session: only `/auth/me` and `/auth/change-password` work) |
| `TWO_FACTOR_SETUP_REQUIRED` | 403 | Redirect to superadmin 2FA enrolment (limited session: only `/auth/me`, `/auth/2fa/enroll`, `/auth/2fa/activate` work) |
| `TWO_FACTOR_INVALID` | 401 | "কোডটি সঠিক নয়" — wrong, stale or already-used code (counts toward the 5-strike account lock) |
| `CHALLENGE_INVALID` | 401 | Password step expired (5 min) or invalid: go back to the password form |
| `TWO_FACTOR_ALREADY_ENABLED` | 409 | Enrol/activate when 2FA is already on |
| `TWO_FACTOR_NOT_STARTED` | 400 | `activate` before `enroll` |
| `TWO_FACTOR_UNAVAILABLE` | 503 | Server has no `TOTP_ENCRYPTION_KEY`; enrolment refused rather than storing a plain seed |
| `NOT_FOUND` | 404 | Friendly not-found (customer) / redirect (staff) |
| `DUPLICATE` | 409 | Field message (e.g. "এই লেবেল ইতিমধ্যে আছে") |
| `ORDER_STATE_INVALID` | 409 | Toast "অর্ডারের অবস্থা বদলে গেছে"; refetch the order |
| `SESSION_CLOSED` | 409 | Cashier: toast "টেবিলের সেশন বন্ধ হয়ে গেছে"; back to X1 |
| `NOTHING_TO_BILL` | 409 | Cashier: "বিল করার মতো কনফার্ম করা অর্ডার নেই" |
| `OVER_REFUND` | 409 | Refund dialog: "পেমেন্টের অবশিষ্টের চেয়ে বেশি"; `details.remaining` pre-fills the max |
| `REFUND_STATE_INVALID` | 409 | Toast "এই রিফান্ডের সিদ্ধান্ত আগেই হয়ে গেছে"; refetch |
| `SELF_APPROVAL` | 403 | Approval modal: "নিজের অনুরোধ নিজে অনুমোদন করা যায় না" — pick another approver (not counted as a wrong PIN) |
| `ORDERS_DISABLED` | 409 | Customer: disabled order button + message |
| `ITEM_UNAVAILABLE` | 409 | Customer: highlight the sold-out lines, ask to remove. `error.details.itemIds` lists the menu item ids (sold out or hidden) |
| `GOOGLE_NOT_REGISTERED` | 404 | `/login` Google button: "এই Google অ্যাকাউন্টে কোনো রেস্টুরেন্ট নেই" with a link to `/register` |
| `GOOGLE_TOKEN_INVALID` | 401 | "Google দিয়ে ঢোকা যায়নি, আবার চেষ্টা করুন" (bad, expired or foreign token; unverified email; not a Google sign-in) |
| `ALREADY_REGISTERED` | 409 | `/register`: "এই Google অ্যাকাউন্টে আগেই অ্যাকাউন্ট আছে" with a link to `/login` |
| `CAPTCHA_FAILED` | 400 | "আপনি রোবট নন তা যাচাই হয়নি, আবার চেষ্টা করুন" (the widget is reset) |
| `CAPTCHA_UNAVAILABLE` | 503 | "যাচাই এখন কাজ করছে না, একটু পরে চেষ্টা করুন" |
| `GOOGLE_DISABLED` | 503 | `/register` and the Google button are hidden or disabled; the page offers contact instead |
| `RATE_LIMITED` | 429 | "কিছুক্ষণ পরে আবার চেষ্টা করুন" |
| `BAD_JSON` | 400 | Not shown to people: a client bug (the body was not valid JSON). Generic "কিছু ভুল হয়েছে" |
| `BAD_REQUEST` | 400 | Not shown to people: the request body could not be read (aborted upload). Generic error |
| `PAYLOAD_TOO_LARGE` | 413 | Not shown to people: a body over the 100 kB limit (notes and names have their own, much smaller limits, so this is a bug or an attack). Generic error |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | Not shown to people: an unsupported content encoding. Generic error |
| `PIN_LOCKED` | 429 | Approval dialog shows lock message. Raised when **this requester** has 3 wrong approval PINs against **this approver** (5 min), or — rarer — when the approver's PIN has been guessed wrong ≥ 12 times in 15 min by many different accounts (everyone is refused until it passes or the owner resets that approver's PIN) |
| `NETWORK` (client-only) | — | Offline badge; queue if allowed else inline error |
| `INTERNAL` | 500 | Fatal/recoverable error card + Sentry |
| `SERVICE_UNAVAILABLE` | 503 | "The service is not ready, try again" card; the serverless host could not reach the database on this request, the next one retries |

---

## 3. State machines (authoritative)

### 3.1 Order status

```mermaid
stateDiagram-v2
  [*] --> placed: customer POST /public/orders or waiter POST /orders
  placed --> confirmed: waiter|manager|owner  PATCH /orders/:id/confirm  (optional edits applied first)
  placed --> rejected: waiter|manager|owner  PATCH /orders/:id/reject {reasonCode,note?}
  placed --> cancelled: customer (own table, only while placed) | waiter|manager|owner
  confirmed --> preparing: kitchen|manager|owner
  confirmed --> cancelled: manager|owner (reason required, audited)
  preparing --> ready: kitchen|manager|owner
  preparing --> cancelled: manager|owner (reason required, audited)
  ready --> served: waiter|manager|owner
  served --> paid: cashier|manager|owner via POST /payments (system-set, never by direct PATCH)
  rejected --> [*]
  cancelled --> [*]
  paid --> [*]
```

| From → To | Actor(s) | Preconditions | Side effects (all in one request) | Socket events |
|---|---|---|---|---|
| ∅ → `placed` (QR) | customer (table token) | restaurant `ordersEnabled`, not suspended; items exist, `isAvailable`; qty/line limits; `clientOrderId` new | recompute prices; snapshot names/prices; assign `orderNo`; attach/open `tableSession`; if `settings.requireWaiterConfirm=false` → also `confirmed` (same request) | `order:new` → waiters; (`order:confirmed` → kitchen, table if auto) |
| ∅ → `placed`/`confirmed` (waiter) | waiter+ | same | `source='waiter'`; status = `confirmed` directly (waiter *is* the verification) | `order:confirmed` → kitchen, table |
| `placed → confirmed` | waiter+ | status is `placed` | optional `items` edit (audit before/after); set `confirmedBy`, `confirmedAt` | `order:confirmed` → kitchen, table |
| `placed → rejected` | waiter+ | status `placed`; `reasonCode` ∈ {`out_of_stock`,`wrong_table`,`duplicate`,`kitchen_closed`,`other`} | store reason, `rejectedBy`, `rejectedAt` | `order:rejected` → table |
| `placed → cancelled` | customer or waiter+ | status `placed` | `cancelledBy` | `order:status` → waiters, table |
| `confirmed|preparing → cancelled` | manager+ | `reasonCode` ∈ {`customer_request`,`kitchen_issue`,`out_of_stock`,`duplicate`,`other`} + audit | audit row | `order:status` → waiters, kitchen, table |
| `confirmed → preparing` | kitchen+ | — | `preparingAt` | `order:status` |
| `preparing → ready` | kitchen+ | — | `readyAt`; all items marked ready | `order:status` |
| `ready → served` | waiter+ | — | `servedAt` | `order:status` |
| `served → paid` | system (payment) | payment covers `total` | `paidAt`; maybe close session | `order:status` |

- Any transition not in the table → `409 ORDER_STATE_INVALID`. Transitions use a **conditional update** (`findOneAndUpdate({_id, status: from}, …)`) so concurrent actors cannot both win.
- Edits are only allowed in `placed`. After confirmation, changes require cancel (manager) + new order.
- **Server status wins** over any client-side belief (offline reconciliation rule).

**Staff endpoints:** `GET /orders?status=a,b&tableId=&since=&cursor=&limit=` · `GET /orders/:id` · `POST /orders` (waiter+, `source='waiter'`, confirmed at once) · `PATCH /orders/:id/confirm {items?}` · `/reject {reasonCode, note?}` · `/status {status: preparing|ready|served}` (role per target: kitchen+ for preparing/ready, waiter+ for served; `paid` is never requestable) · `/cancel {reasonCode?, note?}`. Wrong role → `403 ROLE_FORBIDDEN`; wrong current status → `409 ORDER_STATE_INVALID`.

**Sessions (billing):** `GET /sessions?status=open|billing&limit=` (owner/manager/cashier/waiter; open tables, oldest first, with `orderCount` and `runningTotal`) · `GET /sessions/:id` (the session with its bill; closed sessions too) · `POST /sessions/:id/close {note?}` (**owner/manager only**: a party walked out. Every `served` order and any `placed` one becomes `cancelled` (reason `other`, so it is never a sale), the session closes, the table's `guestEpoch` moves on, the amount written off goes in the audit row `session.close_unpaid`. `409 ORDER_STATE_INVALID` while an order is still `confirmed|preparing|ready`; `409 SESSION_CLOSED` if already closed. On the cashier's bill screen as "বিল ছাড়া টেবিল বন্ধ করুন" with a confirmation that states the amount) · `POST /sessions/:id/bill` (owner/manager/cashier: sets `billing`, recomputes; repeating it is harmless; `409 NOTHING_TO_BILL` / `409 SESSION_CLOSED`). The bill is computed on every call from the orders, never stored: it adds up **accepted unpaid orders** (`confirmed|preparing|ready|served`); `placed`, `cancelled` and `rejected` orders are listed with `billable:false`; `paid` shows in `bill.paid`; `unservedCount` drives the "এখনো পরিবেশিত হয়নি" flag. A new order on a `billing` session returns it to `open`.

**Payments:** `POST /payments {sessionId, orderIds[], method: cash|bkash|nagad|card, tendered? (cash only, paisa), trxId? (bKash/Nagad only, 8–12 A–Z0–9, case-insensitive), idempotencyKey (UUID)}` (owner/manager/cashier; waiter/kitchen → `403`). The amount is **never accepted**: the server adds up the orders' totals (an `amount` field is a `400`). One transaction: payment recorded, orders → `paid`, session → `closed` when no order is left in `placed…served`, audit `payment.create`; `order:status` to waiters and the table afterwards. `201` new / `200` replay of the same `idempotencyKey` (even after the session closed); the same key with a different payment → `409 DUPLICATE`; a `trxId` already used in this restaurant → `409 DUPLICATE {field:'trxId'}` and nothing changes; an order that is not `served` or already `paid` → `409 ORDER_STATE_INVALID {orderIds}`; closed session → `409 SESSION_CLOSED`; orders not in that session or another restaurant → `404`; cash `tendered` below the total → `400 VALIDATION_ERROR` on `tendered`. Two cashiers paying the same order at once: exactly one wins, the other gets `ORDER_STATE_INVALID`.

**Refunds:** `POST /refunds {paymentId, orderId, amount, reasonCode, note?}` (owner/manager/cashier; `note` required for `other`; `orderId` must belong to the payment; `amount ≤ payment.amount − refundedAmount` else `409 OVER_REFUND {remaining}`; `201`, status `requested`, nothing moves) · `GET /refunds?status=&paymentId=&cursor=&limit=` (newest first) · `PATCH /refunds/:id/approve|deny {approverId, pin, note?}` from any cashier/manager/owner session: approver must be an active manager/owner of this restaurant (else `404`) and not the requester (`403 SELF_APPROVAL`, checked before the PIN so it is not a strike); wrong PIN `401 INVALID_CREDENTIALS` (3 strikes → `429 PIN_LOCKED`, 5 min); then one transaction: conditional `requested→approved|denied` (`409 REFUND_STATE_INVALID` if already decided), on approve `payment.refundedAmount += amount` guarded atomically (`409 OVER_REFUND` and full rollback if it would exceed), audit `refund.approve|deny` under the **approver** with `decidedVia` = the session user.

**Reports (owner/manager only):** `GET /reports/sales?from=&to=` (Asia/Dhaka days `YYYY-MM-DD`, inclusive, both default to today, a single bound means that one day, ≤ 366 days) → `{from,to,orders,payments,subtotal,vat,serviceCharge,gross,refunds,refundCount,net,byDay[]}` with every day present (zeros when quiet). Sales = orders that are `paid`, on the day they were paid; refunds = **approved** refunds on the day they were approved; `net = gross − refunds` (a day can be negative). `GET /reports/top-items?from=&to=&limit=` (1–50, default 10) → `{items:[{menuItemId,name,qty,revenue}]}` ranked by units then revenue (revenue before VAT/service; name = the latest one sold). **Audit (owner/manager only):** `GET /audit?action=&actorId=&from=&to=&cursor=&limit=` newest first (`limit` ≤ 100) → `{items:[{id,action,entity,entityId,actorId,actorName,actorRole,before,after,ip,createdAt}], nextCursor}`; keys that look like secrets (hash, token, secret, password, pin, totp) are stripped from `before`/`after`; only this restaurant's rows (platform rows never).

**Contact form (D43):** `POST /public/contact {name, phone, email?, restaurantName?, message, lang?: bn|en, website?}` (no auth; the `website` field is a trap: when it is non-empty the server answers `201` and stores nothing) → `201 {received: true}`; never echoes the input. `400 VALIDATION_ERROR`; `429 RATE_LIMITED` (5 per hour per address). An identical submission (same phone and message) within 10 minutes is accepted but stored once. **Inquiries (superadmin only):** `GET /super/inquiries?status=new|read|handled&limit&cursor` → `{items, nextCursor, counts:{new, read, handled}}`; `PATCH /super/inquiries/:id {status: new|read|handled}` → `{inquiry}` (`404 NOT_FOUND` if missing).

**Calls:** `POST /public/calls {type: waiter|bill}` (table token) → `201`, or `429 RATE_LIMITED` with `details.retryAfterSeconds` inside the 60 s per-(table,type) cooldown; `GET /calls?status=open|handled` and `PATCH /calls/:id/handle` for owner/manager/waiter/cashier (idempotent). Socket: `call:new` and `call:handled` → waiters.

**Customer endpoints (table token, own table only):** `POST /public/orders {clientOrderId(uuid), items:[{menuItemId, variantId?, qty, note?}], tableNote?}` → `201` (new) or `200` (replay of the same `clientOrderId`); `GET /public/orders/:id`; `POST /public/orders/:id/cancel` (only while `placed`; repeating it is harmless). The customer view never contains internal ids, `source`, `clientOrderId` or staff identities. Another table's order id is `404`. Rate limit 10 / 10 min per (IP, table). The three write calls (`POST /public/orders`, `POST /public/orders/:id/cancel`, `POST /public/calls`) need a **current** table token: a token issued before the table's last session closed (paid or idle sweep) is refused `401 TABLE_TOKEN_INVALID` so the next party at the table cannot order with the previous party's token; `GET /public/orders/:id` still works with it, but only for the holder's OWN party: orders placed since the token was issued (and, for a stale token, up to that close); anything else is `404`. A stale token gets **no socket** (refused at the handshake), and the sockets of a table are dropped about 3 s after its session closes, so the next party never receives the previous party's live events. A customer order also re-checks the token's `ge` inside the order transaction, so a request that was in flight while the bill was paid cannot land in the next party's session.

### 3.2 Table session

```mermaid
stateDiagram-v2
  [*] --> open: first order placed at a table with no open session
  open --> open: more orders attach (orderIds[])
  open --> billing: cashier opens bill (POST /sessions/:id/bill)
  billing --> open: new order placed (bill is recomputed)
  billing --> closed: all non-cancelled orders paid
  open --> closed: owner/manager "close without payment" (POST /sessions/:id/close) | idle job > 12 h with no active orders
```
One open session per table (partial unique index). A new QR scan after `closed` just opens the menu; a new session starts with the next order.

### 3.3 Refund

```mermaid
stateDiagram-v2
  [*] --> requested: cashier+ POST /refunds {paymentId, orderId, amount, reasonCode, note?}
  requested --> approved: PATCH /refunds/:id/approve {approverId, pin} (approver = manager|owner ≠ requester; submitted from any cashier|manager|owner session)
  requested --> denied: PATCH /refunds/:id/deny {approverId, pin, note}
  approved --> [*]
  denied --> [*]
```
Rules: `amount ≤ payment.amount − Σ approved refunds`. Wrong approval PIN → `INVALID_CREDENTIALS` and counts toward a 3-strike, 5-minute `PIN_LOCKED` for **that (approver, requester) pair**, where the requester is the logged-in session user (usually the cashier; the approver is chosen from a dropdown of active managers/owners on the device). So a cashier can only lock *themselves* out of a manager, never the manager for anyone else; only the restaurant owner can lock an approver out for everyone (deactivate the user in the staff page, or reset the PIN). A correct PIN resets the pair; the 3rd wrong PIN is audited as `auth.pin_locked` (actor = requester, entity = approver). **Global brake:** if the wrong-PIN strikes of all requesters against one approver reach 12 within 15 minutes (only possible with 4+ different accounts all guessing), every requester gets `PIN_LOCKED` for that approver until the strikes age out or the owner resets that approver's PIN (which also clears all their strikes). Refund rows are never edited/deleted; every transition writes `auditLogs`.

### 3.4 Customer table token
`GET /public/r/:slug/t/:qrToken` → server validates (`tables.qrToken`, table active, restaurant active) → returns `{ restaurant, table, menu, sessionToken }`. `sessionToken` = JWT `{typ:'table', restaurantId, tableId, rot, ge}` (`ge` = the table's `guestEpoch` at issue; a token without `ge` counts as 0), TTL **4 h**, used as `Authorization: Bearer` on all `/public/*` calls and for the socket. `sessionToken` is `null` when the caller already sent a still-valid session for this table (same QR rotation **and** same `guestEpoch`: keep using it; after the table's session was closed the scan returns a NEW token instead); a conditional request (`If-None-Match`) gets `304` only in that case. Suspended restaurant → `403 ACCOUNT_SUSPENDED`; every other bad QR (wrong slug, unknown/rotated token, inactive table) is an identical `404`. Closing a table session (payment that settles the last open order, or the 12 h idle sweep) bumps `tables.guestEpoch`; a token with an older `ge` still authenticates (reads) but is **stale**: the write routes answer `401 TABLE_TOKEN_INVALID` (no new error code). Token invalid/expired → customer sees C-ERR "QR আবার স্ক্যান করুন" (re-scan) — no silent refresh.

---

## 4. Screens

Notation per screen: **Purpose · Data · Layout · Actions · States · Errors**. "→" = navigation.

### 4.0 Public website (D41: a small site, not one scroll)

Public, signed-out, browser tab. **Data:** none (static copy; `VITE_CONTACT_PHONE` optional). All pages share one layout: sticky header (brand · links *ফিচার* · *কীভাবে কাজ করে* · *দাম* · *আমাদের সম্পর্কে* · *যোগাযোগ* · theme · language · **লগইন**; on phones the links sit in a menu sheet, **লগইন** stays visible) and a footer (the same links, the honest line, language). Each page sets its own `document.title` and meta description. No cookies, no third-party script, no analytics (NG-17).

| Route | Page | Content |
|---|---|---|
| `/` **H1** | Home (short) | hero (promise, **লগইন**, *কীভাবে কাজ করে*, three product cards with real dish photos) · the four steps in one line each · who gets what in one line each · **every screen** (ten sample-data cards: dashboard, order tracker, waiter's tables, tables and QR, menu, report, refunds, audit log, staff, settings) · three feature highlights · the price line · closing call to action. Every block links to its full page. |
| `/features` **H2** | Features | every feature as its own row with a true-size interface fragment (offline, money, refund, audit, separate screens, Bangla, install as an app) |
| `/how-it-works` **H3** | How it works | the pinned four-stage walk-through with the live order ticket; the five roles and what each one gets |
| `/pricing` **H4** | Pricing | the one price line the owner approved (D29), what it includes, what it does not (no commission, RestoQR never holds money), and the questions people ask (FAQ) |
| `/about` **H5** | About | what RestoQR is and is not, the honest limits, who it is for. No invented team, numbers, logos or testimonials. |
| `/contact` **H6** | Contact | the phone/WhatsApp buttons (only when `VITE_CONTACT_PHONE` is set) **and the contact form** (D43): *নাম* (required, 2–80), *ফোন* (required, 8–15 digits; spaces, `+`, `-`, `()` allowed), *ইমেইল* (optional), *রেস্টুরেন্টের নাম* (optional, ≤ 80), *বার্তা* (required, 10–1000), plus a hidden trap field (`website`, off-screen, `tabindex=-1`, `autocomplete=off`; real people never fill it). Submit → `POST /public/contact`. States: idle · submitting (button disabled, label `common.loading`) · success (the form is replaced by a confirmation: "ধন্যবাদ, আমরা শিগগির যোগাযোগ করব", with the phone/WhatsApp buttons if configured) · field errors (`VALIDATION_ERROR` `details[].path`, text kept) · `429 RATE_LIMITED` ("কিছুক্ষণ পরে আবার চেষ্টা করুন", text kept) · network error (retry, text kept). Nothing is emailed. |
| `/privacy` **H7** | Privacy Policy | plain-language text of what RestoQR keeps (accounts, restaurant records, the contact form), why, cookies and browser storage (refresh cookie, language/theme, offline outbox), the kinds of provider it relies on (hosting, database, image storage, optional error monitoring), **by category only: no vendor or technology names are published (D45)**, security, retention (contact messages: 12 months after handled), the reader's rights, how changes are announced; a contents list, a *last updated* date, a *contact us* button. Linked from the footer only (D44). Strings: `marketing.legal.privacy`. |
| `/terms` **H8** | Terms and Conditions | the service (and that RestoQR does not hold money), accounts, price (৳999/month, first 30 days free, confirmed on opening), the customer's data and content, rules of use, VAT/tax (the restaurant's duty), availability, limits of liability, closing an account, changes, governing law (Bangladesh), contact; same layout as `/privacy`. Linked from the footer only (D44). Strings: `marketing.legal.terms`. **Both texts are drafts written from the product's real behaviour; a Bangladeshi lawyer must review them before real customers sign up.** |

- **Actions:** *লগইন* → `/login`; header links → the six pages; the footer (a full-orange field: the logo in a white tile, *কথা বলুন* → `/contact`, call/WhatsApp when configured, the six pages, *প্রাইভেসি পলিসি* → `/privacy`, *শর্তাবলি* → `/terms`, login, language, the CC0 photo credit, the name once more very large) → the pages above (client-side navigation); *যোগাযোগ করুন* → `tel:`/`https://wa.me/` link; theme and language toggles as on `/login`. Skip-to-content link on every page.
- **States:** loading (route skeleton while the chunk and strings load) · loaded. No data, so no error or empty state. **Errors:** chunk-load failure → `/offline` like every lazy route. An unknown public path → the 404 page.
- **Rules:** a signed-in user opening any public page is redirected to their role home before anything renders (as for `/` before); standalone PWA → `/login`; each page has one `h1` and its own title and description; `sitemap.xml` and `robots.txt` are generated at build from `VITE_PUBLIC_APP_URL` (a placeholder domain or localhost is never written into them). Motion: Framer Motion on the public pages (D40), CSS only inside the customer app.

### 4.1 Authentication

#### L1 `/login` ✔B
- **Data:** none. **Layout:** brand header, language toggle, tabs *ইমেইল দিয়ে* / *পিন দিয়ে*, form, submit.
- **Actions:** `Submit` → `POST /auth/login` (email tab) or `POST /auth/pin-login` (`restaurantSlug`, `pin`). Success → role home / `state.from`. Tab switch clears error. Language toggle persists `localStorage.lang`.
- **States:** idle · submitting (button disabled, label `common.loading`) · error (red `role=alert` banner).
- **Errors:** per §2.5. Authenticated user visiting `/login` → redirected to home.
- **Google (D54):** under the form, after a divider, *Google দিয়ে চালিয়ে যান* (only when `GET /auth/google/config` says `enabled`). The Firebase popup returns an ID token; the screen sends it with the Turnstile token to `POST /auth/google`. `GOOGLE_NOT_REGISTERED` → message with a link to `/register`. A superadmin cannot use it (password + 2FA only).
- **Email link (D55):** below Google, *ইমেইলে লগইন লিংক পাঠান*: an email field and *লিংক পাঠান*. Firebase mails a one-time link to `/auth/email`; the screen then says *ইমেইল দেখুন*. Nothing is stored except the address in `localStorage` (`restoqr.emailLink`, never a token), so the link can be completed on the same browser.
- **Planned:** remember last restaurant code on PIN tab (localStorage, not secret).

#### L6 `/auth/email` (D55)
- **When:** the visitor opens the link from the email. **Actions:** the Turnstile widget (when configured), then *চালিয়ে যান*: Firebase completes the link, the screen sends the ID token to `POST /auth/google` (or `/auth/google/register` when the link was asked for on `/register`; the restaurant name and code come back from `localStorage`), and the visitor lands home. If the link is opened on another device the address is asked for first and the flow is a sign-in.
- **States:** needs captcha · ready · signing in · *link expired or used* (message + link back to `/login`) · error per §2.5. A signed-in user is redirected home.

#### L5 `/register` (D54)
- **Data:** `GET /auth/google/config` → `{ enabled, firebase: {apiKey, authDomain, projectId, appId}, turnstileSiteKey }`. **Layout:** the login screen's shell: title *আপনার রেস্টুরেন্ট খুলুন*, *রেস্টুরেন্টের নাম* (required, 2–80), *রেস্টুরেন্টের কোড* (optional, 3–40 of a–z 0–9 `-`; left empty it is made from the name; never changes), the Turnstile widget, *Google দিয়ে সাইন আপ*, and a link to `/login`.
- **Actions:** the button opens the Google popup, then `POST /auth/google/register {idToken, captchaToken, restaurantName, restaurantSlug?}` → `201`, the same session as a login, user lands on `/admin` as the owner of an empty restaurant (the empty states guide the first menu and tables). Errors per §2.5 (`ALREADY_REGISTERED`, `DUPLICATE` for a taken code, `CAPTCHA_FAILED`).
- **States:** idle · popup open · submitting · error banner · *not configured* (`enabled:false`: a banner and the contact button instead of the form).
- **Email link (D55):** the same form can send a sign-up link instead (*ইমেইলে সাইন আপ লিংক পাঠান*); the name and code are kept for `/auth/email`.
- **Rules:** no password is ever set; the owner's name and photo come from the Google profile (the photo is shown in the staff header); an email-link account has no photo; a signed-in user is redirected home.

### 4.2 Customer (no login; table token in URL)

#### C1 Menu `/r/:slug/t/:token`
- **Data:** restaurant name/logo, table label, categories + items (available flag), `ordersEnabled`.
- **Layout (mobile-first):** sticky header (logo, table chip "টেবিল ৫", language toggle) → category chips (horizontal, sticky) → item list (thumbnail 400×300, name, price, "শেষ" badge if unavailable) → sticky bottom bar "কার্ট দেখুন · ৳xxx · N আইটেম" when cart non-empty → floating "ওয়েটার ডাকুন".
- **Actions:**
  - Tap item → **C2 sheet** (bottom sheet): image, description, variant radio, quantity stepper, note (≤120 chars), `Add to cart` (disabled if unavailable).
  - Category chip → scroll to section.
  - Bottom bar → C3. "ওয়েটার ডাকুন" → confirm dialog → `POST /public/calls {type:'waiter'}`; 60-s cooldown ("ডাকা হয়েছে").
- **States:** loading skeleton · loaded · `ordersEnabled=false` (banner "এখন অর্ডার নেওয়া বন্ধ", add-to-cart disabled) · empty menu ("মেনু এখনো তৈরি হয়নি") · offline (show cached menu with banner "ইন্টারনেট নেই — অর্ডার পাঠানো যাবে না") · invalid/expired QR (C-ERR).
- **Cart** is Zustand + `localStorage` keyed by `tableId` (survives reload; cleared on order success).

#### C3 Cart `/r/:slug/t/:token/cart`
- **Layout:** line list (name, variant, note, qty stepper, line price) → subtotal / VAT / service charge / total (**display estimate**; server value is authoritative and shown after placing) → optional table note → `অর্ডার পাঠান`.
- **Actions:** stepper (0 removes), edit note, `অর্ডার পাঠান` → generates `clientOrderId` once per attempt (persisted) → `POST /public/orders`.
- **States:** empty cart ("কার্ট খালি" + `মেনুতে ফিরুন`) · submitting (button disabled, spinner) · network failure (keep cart + same `clientOrderId`, message "পাঠানো যায়নি, আবার চেষ্টা করুন") · `ITEM_UNAVAILABLE` (affected lines flagged, button disabled until removed) · `ORDERS_DISABLED`.
- **Success:** clear cart → C4.

#### C4 Order tracking `/r/:slug/t/:token/order/:orderId`
- **Data:** order + status timeline; socket room `table:{tableId}`; poll `GET /public/orders/:id` every 10 s if socket down.
- **Layout:** big status (`placed` "ওয়েটার যাচাই করছেন" → `confirmed` "রান্নাঘরে পাঠানো হয়েছে" → `preparing` "রান্না চলছে" → `ready` "প্রস্তুত" → `served` "পরিবেশিত"), item summary, `আরও অর্ডার` (→ C1), `বিল চাই` (`POST /public/calls {type:'bill'}`).
- **Rejected:** red card with reason text (from code) + `কার্ট এডিট করে আবার অর্ডার দিন` → C3 with the rejected items pre-loaded.
- **Cancelled:** neutral card "অর্ডার বাতিল হয়েছে".
- **Action:** `বাতিল করুন` visible only while `placed`.
- **States:** loading · live · stale (socket down: badge "লাইভ আপডেট বন্ধ, রিফ্রেশ হচ্ছে") · not found.

#### C-ERR Invalid / expired QR
Card: "এই QR কোডটি কাজ করছে না" + "টেবিলের QR আবার স্ক্যান করুন বা ওয়েটারকে ডাকুন". No retry button (token cannot self-heal).

### 4.3 Waiter

#### W1 Inbox `/staff/waiter`
- **Data:** `GET /orders?status=placed` + socket `order:new`. Secondary tab "চলমান" (confirmed/preparing/ready) and "calls".
- **Layout:** header (StaffLayout) → tabs *নতুন (n)*, *চলমান*, *কল* → cards sorted oldest-first: table label, age (mm:ss, turns amber > 2 min, red > 5 min), item count, total → FAB `+ নতুন অর্ডার`.
- **Actions:** card → W2. FAB → W3. On `order:new` → sound (if user has interacted; show "শব্দ চালু করুন" button first time, with a one-line state under it; shared module `lib/staffSound.js`, flag `waiter.sound`) + vibrate + badge. Calls: `হ্যান্ডেল করেছি` → `PATCH /calls/:id/handle`.
- **States:** loading skeleton · empty "কোনো নতুন অর্ডার নেই" · offline (cached list + badge; confirm/reject disabled — they need the server) · socket reconnecting (backfill via `?since=`).

#### W2 Order review `/staff/waiter/orders/:id`
- **Layout:** table + age + source → editable line list (qty stepper, remove, note) → totals → sticky action bar.
- **Actions:**
  - `কনফার্ম` → `PATCH /orders/:id/confirm` (with edited `items` if changed). Success → back to W1 + toast.
  - `রিজেক্ট` → dialog: reason radio (codes) + optional note → `PATCH /orders/:id/reject`.
  - Add item (opens menu picker).
- **States:** loading · loaded · `ORDER_STATE_INVALID` (someone else acted → toast + back to W1) · saving.
- For orders not in `placed`: read-only with status; `served` button if `ready`.

#### W3 Manual order `/staff/waiter/new`
- Pick table (grid by section) → menu picker (search + category) → cart → `পাঠান` → `POST /orders` (`source='waiter'`, status `confirmed`). **Works offline:** `enqueue('order', payload)` returns immediately; row shows "সিঙ্কের অপেক্ষায়" until acknowledged.
- States: no tables ("টেবিল নেই — ম্যানেজারকে বলুন"), offline cached menu missing ("মেনু ক্যাশ হয়নি — একবার অনলাইনে খুলুন").

#### W4 Tables `/staff/waiter/tables`
- Grid of tables colour-coded: free / has active order / call pending / bill requested. Tap → list of that table's orders.

### 4.4 Kitchen

#### K1 KDS `/staff/kitchen`
- **Data:** `GET /kitchen/orders` (`confirmed|preparing|ready`) + `order:confirmed`, `order:status`. The sold-out dialog also reads `GET /menu/categories` and `GET /menu/items` (only while it is open).
- **Layout:** board that follows the user's light/dark choice (D39), width capped, one column on phone and tablet portrait and three from 1024 px, columns **নতুন | রান্নায় | প্রস্তুত**; ticket = order no, table, source badge, elapsed timer, item lines (qty × name, variant, note highlighted). No images.
- **Actions:** ticket tap/long-press → advance (`confirmed → preparing → ready`) with 5-second undo toast; per-item tick (`PATCH /kitchen/orders/:id/items/:itemId`); `ready` tickets vanish after waiter marks served.
- **Timers:** green < 8 min · amber 8–15 · red > 15 (thresholds in restaurant settings later; constants now).
- **Sound:** a visible toggle **শব্দ চালু করুন / শব্দ বন্ধ করুন** in the board header. On `order:confirmed` a clipped three-blip triangle tone (784 Hz, ~0.6 s, near full level) plays (different from the waiter's twice-repeated rising chime and the cashier's twice-repeated falling one, so one person between screens can tell them apart). Same rules as W1: off until pressed (browsers need a gesture), choice remembered per role (`kitchen.sound`), a line under the button says the state in words, and when it was remembered but the browser has not allowed audio yet it says "ব্রাউজার শব্দ আটকে রেখেছে — স্ক্রিনে একবার ট্যাপ করুন" (the first tap unlocks it).
- **Sold-out switch:** header button **মেনুর আইটেম শেষ/আছে** opens a dialog: search box, a **শুধু শেষ** filter chip, a count ("N টি আইটেম শেষ"), and the orderable menu items grouped by category, each with a switch আছে/শেষ (≥ 48 px). Flipping is instant and optimistic via `PATCH /menu/items/:id/availability {isAvailable}` (owner, manager, kitchen); on error only that switch goes back and a toast says why. Needs the server: offline the switches are disabled with a line explaining it. Hidden items and items of a switched-off category are not listed. The menu is fetched only when the dialog opens.
- **States:** empty "কোনো অর্ডার নেই" · socket down (red top strip "সংযোগ নেই — অর্ডার আসছে না হতে পারে" + auto backfill on reconnect) · Wake Lock acquired.

### 4.5 Cashier

#### X1 Open tables `/staff/cashier`
- List of `open|billing` sessions: table, order count, running total, age. Search by table. Empty: "কোনো খোলা টেবিল নেই".
- **Sound:** toggle **শব্দ চালু করুন / শব্দ বন্ধ করুন** in the page header (same rules as W1; flag `cashier.sound`). When a table asks for the bill (`call:new` with `type: 'bill'`, which the server already delivers to cashiers: cashier is in the `waiters` room) a falling two-note tone plays and a toast "টেবিল N বিল চাইছে" stays until dismissed. Plain waiter calls are ignored. The alert is also mounted on X2, where the toggle is not shown.
#### X2 Bill & pay `/staff/cashier/sessions/:id`
- **Layout:** order list with statuses (non-`served` flagged "এখনো পরিবেশিত হয়নি" — cashier may still bill after manager override flag) → subtotal, VAT (`vatPercent`), service charge, total → payment method segmented control (labels: **ক্যাশ** / **বিকাশ** / **নগদ (Nagad)** / **কার্ড** — never label cash "নগদ", it collides with the Nagad brand; values `cash|bkash|nagad|card`) → fields: cash `tendered` (shows change), bKash/Nagad `TrxID` (required, 8–12 alphanumeric, uppercase) → `পেমেন্ট নিন`.
- **Actions:** `POST /sessions/:id/bill` (recompute) on open; `POST /payments` with `idempotencyKey` (UUID persisted for the screen) → success: orders `paid`, session closes → printable bill (`window.print()` of a plain bill view) → X1.
- **Refund:** per paid order `রিফান্ড চাই` → dialog (amount, reason code, note) → `POST /refunds` → status chip "ম্যানেজারের অনুমোদনের অপেক্ষায়". Approval happens inline on the same device: `ম্যানেজার পিন` modal (pick approver from the manager/owner list, enter PIN on a masked keypad) or on **A5** by a logged-in manager.
- **States:** offline (screen read-only, banner "বিলিং-এর জন্য ইন্টারনেট দরকার") · `DUPLICATE` trxId ("এই TrxID আগেই ব্যবহার হয়েছে") · amount mismatch (server rejects; UI re-fetches).

### 4.6 Manager / Owner (admin)

#### A0 `/admin` Dashboard — today: orders, gross, refunds, open tables, pending refund approvals badge; quick links.
#### A1 Menu `/admin/menu`
- Left: category list (drag/↑↓ reorder, active toggle, add/edit). Right: items of selected category: thumbnail, name, price, availability switch (instant, optimistic, `menu:updated`).
- Actions: `+ আইটেম` → A2; delete (confirm dialog; soft-delete if item appears in any order → `isActive=false`).
- Empty: "প্রথম ক্যাটাগরি যোগ করুন".
#### A2 Item editor `/admin/menu/items/:id` (`new` for create)
- Fields: nameBn* , nameEn, descriptionBn, price*, category*, prep time, tags, variants (name + price delta, add/remove), availability, image.
- Image flow: choose file → client resize (max 1600 px, target < 1 MB) → `POST /uploads/sign` → direct Cloudinary upload (progress bar) → save item with `{publicId,url,width,height,version}`; replace → old image destroyed server-side.
- Validation per field (Zod mirror); price > 0; unsaved-changes guard on navigation.
#### A3 Tables `/admin/tables`
- Table list (label, section, capacity, active). Actions: add/edit, deactivate, `QR নতুন করুন` (confirm: "পুরনো প্রিন্ট করা QR আর কাজ করবে না"), `QR শিট প্রিন্ট` → A4. `ক্লায়েন্ট প্রিভিউ` opens a dialog with a phone frame that shows what a customer sees after scanning (restaurant header, first table's label, category chips, the first category's dishes with the owner's real photos, names and prices). It is a read-only drawing built from the owner's own menu data, not the live customer page, so nothing in it can place an order; a second button opens the real page in a new tab (an order placed there is a real order). Needs at least one active table.
#### A4 `/admin/tables/print` — A4-page grid, each cell: restaurant name, table label, QR (encodes `https://app.<domain>/r/{slug}/t/{qrToken}`), "স্ক্যান করে অর্ডার করুন". `@media print` rules; `Print` button. **Link origin rule (owner, 2026-12-25):** the origin is `VITE_PUBLIC_APP_URL` when it is a real http(s) address, otherwise the address the admin was opened from. So on the live site the QR always carries the live address; `localhost` only appears while developing on this computer (with a screen-only warning). A configured value that is `localhost` on a real host, the `YOUR-DOMAIN` placeholder, or not an http(s) URL is ignored.
#### A5 Refunds `/admin/refunds` — pending list (order, amount, reason, requester, age); `অনুমোদন` → approver + PIN modal (approver preselected to self; numeric keypad, masked); `বাতিল` → note + PIN. Approved/denied history tab.
#### A6 Reports `/admin/reports` — date range (today/7d/30d/custom, Asia/Dhaka) → cards (orders, gross, VAT, service, refunds, net) + top-items table. Empty range: "এই সময়ে কোনো বিক্রি নেই".
#### A7 Audit `/admin/audit` — table (time, actor, action, entity, summary), filters, row expand shows before/after JSON (read-only, no export in MVP).
#### A8 Staff `/admin/staff` (owner) — list; add (name, role, email+password **or** PIN); reset PIN; deactivate. PIN uniqueness checked server-side.
**Edit** (owner only): rename and change role in a dialog. A role may only change inside its login group — waiter ↔ kitchen (PIN) and cashier ↔ manager (email); never to or from `owner`/`superadmin`, and the owner's own role is fixed (`400 VALIDATION_ERROR`; to move someone across groups, add a new account). A role change ends the person's sessions at once (refresh tokens revoked, sockets dropped) and is audited as `user.update`.
#### A9 Settings `/admin/settings` (owner) — name, logo, phone, address, VAT %, service %, `requireWaiterConfirm`, `ordersEnabled`. Each change audited.
**Logo:** choose JPG/PNG/WebP → shrunk in the browser to 512 px → signed upload (`POST /uploads/sign {kind:'logo'}`, owner only) → saved at once with `PATCH /restaurant {logo}`; Remove sends `logo:null`. Progress, retry and a "not configured" note follow the menu-image field (A2).

### 4.7 Super admin
- **S1** list restaurants (name, slug, plan, status, created); `+ নতুন`. A brand-tint hero band (3D icon, title, one line, `+ নতুন`, the plans of the loaded restaurants as counts), four stat tiles with 3D icons (total, active, suspended, new messages → `/super/inquiries`), state filter chips (shown from two states up, client-side over the loaded pages), and one card per restaurant with a status-tinted band, the logo tile, status and plan, phone, joined date, **বিস্তারিত** and suspend/reactivate (D58).
- **S2** onboard: name, slug (auto from name, editable, uniqueness check), VAT/service, owner name/email/temporary password (forced change on first login — to build) → creates restaurant + owner in one request.
- **S3** detail: suspend/unsuspend (confirm) and a read-only look inside the restaurant (D59): overview (today's sales, counts), menu, tables (no QR), staff, refunds, reports, audit log. Nothing on these tabs changes data.
- **S4** inquiries (D43): the contact-form inbox. Nav entry *যোগাযোগের বার্তা* with a count of **new** ones. `GET /super/inquiries?status=` (tabs *নতুন* · *পড়া হয়েছে* · *সম্পন্ন* · *সব*, newest first, cursor pagination) → rows with name, phone, restaurant name, the first line of the message, time, a status chip. Opening a row shows the full message, email if given, and the buttons *ফোন করুন* (`tel:`), *WhatsApp* (`https://wa.me/<digits>`; a Bangladesh number starting `01` is turned into `8801…`), *পড়া হয়েছে*, *সম্পন্ন* → `PATCH /super/inquiries/:id {status}`. Opening a **new** inquiry marks it read automatically (one PATCH). States: loading (skeleton) · loaded · empty per tab ("কোনো বার্তা নেই") · error (retry). The message is plain text (React escapes it; never rendered as HTML).

---

## 5. Button-action contract (summary for agents)

| Button | Screen | Method + path | Optimistic? | Offline? |
|---|---|---|---|---|
| অর্ডার পাঠান | C3 | `POST /public/orders` | no | **No** (cloud-only; keep cart) |
| ওয়েটার ডাকুন / বিল চাই | C1/C4 | `POST /public/calls` | no | No |
| কনফার্ম | W2 | `PATCH /orders/:id/confirm` | no (server wins) | No |
| রিজেক্ট | W2 | `PATCH /orders/:id/reject` | no | No |
| নতুন অর্ডার পাঠান | W3 | `POST /orders` | yes (outbox) | **Yes** |
| পরিবেশিত | W1/W4 | `PATCH /orders/:id/status {served}` | yes | queue allowed |
| শুরু / প্রস্তুত | K1 | `PATCH /orders/:id/status` | yes + undo | queue allowed |
| মেনুর আইটেম শেষ/আছে (সুইচ) | K1 | `PATCH /menu/items/:id/availability {isAvailable}` | yes (rollback on error) | No |
| শব্দ চালু/বন্ধ করুন | W1/K1/X1 | none (local flag per role) | n/a | works offline |
| পেমেন্ট নিন | X2 | `POST /payments` | no | **No** |
| রিফান্ড চাই / অনুমোদন | X2/A5 | `POST /refunds`, `PATCH /refunds/:id/approve {approverId,pin}` | no | **No** |
| মেনু সেভ | A2 | `POST/PATCH /menu/items` | no | **No** |
| শেষ/আছে সুইচ | A1 | `PATCH /menu/items/:id {isAvailable}` | yes (rollback on error) | No |

"Queue allowed" = status transitions can be buffered in the outbox; on replay the server may answer `ORDER_STATE_INVALID`, which parks the item and shows the badge `offline.failed`.
