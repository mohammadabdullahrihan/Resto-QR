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
| `/r/scan` | anonymous (guest) | **C0** Scan a table QR (D99): the installed guest app's start screen; camera + the browser's own QR reader; opens the table's menu | `customerScan` | ✔B |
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
| `/admin/subscription` | owner | **A10** Subscription: fee, pay number, submit a TrxID (D67) | `admin` | built |
| `/admin/feedback` | owner, manager | **A13** Guests' ratings: average, star bars, newest comments (D94) | `admin` | built |
| `/admin/guide` | owner, manager | **A12** Restaurant guide: the whole user manual, prices included, and a PDF to save (D77) | `guide` | built |
| `/admin/outlets` | owner | **A11** Outlets: combined sales, per-outlet list, switch, copy menu (D71) | `admin` | built |
| `/super` | superadmin | **S1** Restaurants list | `super` | stub |
| `/super/restaurants/new` | superadmin | **S2** Onboard restaurant | `super` | todo |
| `/super/restaurants/:id[/:tab]` | superadmin | **S3** Restaurant detail (suspend/unsuspend) and read-only look inside: overview, menu, tables, staff, refunds, reports, audit | `super`, `ops`, `catalog` | todo |
| `/super/inquiries` | superadmin | **S4** Inquiries (contact-form inbox, D43) | `super` | todo |
| `/super/offer` | superadmin | **S5** Offer (the website's time-limited offer, D63) | `super`, `marketing` | built |
| `/super/payments` | superadmin | **S6** Subscription payments to confirm (D67) | `super` | built |
| `/super/idle` | superadmin | **S7** Idle free restaurants (D86) | `super` | built |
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
- **No-socket build (D104):** when the web app is built with `VITE_REALTIME=off` (the API host cannot hold a socket, e.g. Vercel) none of the above runs: the status is `polling`, and every live list (waiter inbox, calls, sessions, kitchen board, cashier sessions) refetches every 10 s while the tab is in front; the admin dashboard every 20 s. An order, call or kitchen ticket that appears in a poll gives the same sound, toast and highlight as the socket event would (the first load never rings). The staff header shows a calm strip: how often the lists refresh, how long ago they last did, and a **Refresh** button. The same 10 s polling is the fallback when a socket build loses its connection (`down`, warning strip). The customer tracking page skips the socket and polls every 10 s, with no "stale" banner.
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
| `NOT_DELETABLE` | 409 | Super admin only (D82): toast "এই রেস্টুরেন্ট ডিলিট করা যাবে না: সে পেমেন্ট করেছে বা আউটলেট গ্রুপে আছে। স্থগিত করুন।" |
| `DUPLICATE` | 409 | Field message (e.g. "এই লেবেল ইতিমধ্যে আছে") |
| `ORDER_STATE_INVALID` | 409 | Toast "অর্ডারের অবস্থা বদলে গেছে"; refetch the order |
| `SESSION_CLOSED` | 409 | Cashier: toast "টেবিলের সেশন বন্ধ হয়ে গেছে"; back to X1 |
| `NOTHING_TO_BILL` | 409 | Cashier: "বিল করার মতো কনফার্ম করা অর্ডার নেই" |
| `OVER_REFUND` | 409 | Refund dialog: "পেমেন্টের অবশিষ্টের চেয়ে বেশি"; `details.remaining` pre-fills the max |
| `REFUND_STATE_INVALID` | 409 | Toast "এই রিফান্ডের সিদ্ধান্ত আগেই হয়ে গেছে"; refetch |
| `SELF_APPROVAL` | 403 | Approval modal: "নিজের অনুরোধ নিজে অনুমোদন করা যায় না" — pick another approver (not counted as a wrong PIN) |
| `ORDERS_DISABLED` | 409 | Customer: disabled order button + message |
| `PLAN_LIMIT` | 409 | A restaurant on the free plan has used its orders for this month (D85). Customer: the order is not sent; message "এই মাসের অর্ডার সীমা শেষ, ওয়েটারকে বলুন" (no retry button). Waiter: the same message as a toast. The owner sees the usage on the subscription page and can pay to lift it |
| `ITEM_UNAVAILABLE` | 409 | Customer: highlight the sold-out lines, ask to remove. `error.details.itemIds` lists the menu item ids (sold out or hidden) |
| `GOOGLE_NOT_REGISTERED` | 404 | `/login` Google button: "এই Google অ্যাকাউন্টে কোনো রেস্টুরেন্ট নেই" with a link to `/register` |
| `GOOGLE_TOKEN_INVALID` | 401 | "Google দিয়ে ঢোকা যায়নি, আবার চেষ্টা করুন" (bad, expired or foreign token; unverified email; not a Google sign-in) |
| `ALREADY_REGISTERED` | 409 | `/register`: "এই Google অ্যাকাউন্টে আগেই অ্যাকাউন্ট আছে" with a link to `/login` |
| `CAPTCHA_FAILED` | 400 | "আপনি রোবট নন তা যাচাই হয়নি, আবার চেষ্টা করুন" (the widget is reset) |
| `CAPTCHA_UNAVAILABLE` | 503 | "যাচাই এখন কাজ করছে না, একটু পরে চেষ্টা করুন" |
| `GOOGLE_DISABLED` | 503 | `/register` and the Google button are hidden or disabled; the page offers contact instead |
| `RATE_LIMITED` | 429 | "কিছুক্ষণ পরে আবার চেষ্টা করুন" |
| `PAYMENT_PENDING` | 409 | A10: "আগের পেমেন্টটি যাচাইয়ের অপেক্ষায় আছে" (one pending submission per restaurant); the form is disabled |
| `PAYMENT_STATE_INVALID` | 409 | S6: toast "এই পেমেন্টের সিদ্ধান্ত আগেই হয়ে গেছে"; the list reloads |
| `PAYMENTS_NOT_CONFIGURED` | 503 | A10: the pay number is not set on the server; the page says to contact RestoQR and the form is disabled |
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

**Payments:** `POST /payments {sessionId, orderIds[], method: cash|bkash|nagad|card, tendered? (cash only, paisa), tip? (paisa, integer ≥ 0, default 0, at most the bill; D97), trxId? (bKash/Nagad only, 8–12 A–Z0–9, case-insensitive), idempotencyKey (UUID)}` (owner/manager/cashier; waiter/kitchen → `403`). The amount is **never accepted**: the server adds up the orders' totals (an `amount` field is a `400`). One transaction: payment recorded, orders → `paid`, session → `closed` when no order is left in `placed…served`, audit `payment.create`; `order:status` to waiters and the table afterwards. `201` new / `200` replay of the same `idempotencyKey` (even after the session closed); the same key with a different payment → `409 DUPLICATE`; a `trxId` already used in this restaurant → `409 DUPLICATE {field:'trxId'}` and nothing changes; an order that is not `served` or already `paid` → `409 ORDER_STATE_INVALID {orderIds}`; closed session → `409 SESSION_CLOSED`; orders not in that session or another restaurant → `404`; cash `tendered` below the total → `400 VALIDATION_ERROR` on `tendered`. Two cashiers paying the same order at once: exactly one wins, the other gets `ORDER_STATE_INVALID`.

**Subscription payments (D67, manual record, no gateway):** `GET /subscription` (owner) → `{ plan, subscriptionStatus, paidUntil, fee: { amountPaisa, regularPaisa, offer: { offerPaisa, endsAt } | null }, payNumber | null, methods: ["bkash","nagad"], periodDays: 30, payments: [≤20 newest] }`. The fee is server-derived: the running site offer's price (`D63`), else `SUBSCRIPTION_FEE_PAISA` (default 199900); `payNumber` is `SUBSCRIPTION_PAY_NUMBER`. · `POST /subscription/payments {method: bkash|nagad, trxId (8–12 A–Z0–9, case-insensitive), senderNumber (BD mobile, +880 or 01…)}` (owner only) → `201 {payment}`; the amount is never taken from the client (`expectedPaisa` = the fee at that moment); at most one `pending` per restaurant (`PAYMENT_PENDING`); a TrxID is unique across the whole platform (`DUPLICATE`, field `trxId`); `PAYMENTS_NOT_CONFIGURED` when no pay number is set; audited `subscription.payment.submit`. · Super admin: `GET /super/subscription-payments?status=pending|confirmed|rejected|all&restaurantId?&limit&cursor` → `{ items: [payment + restaurant {id,name,slug}], nextCursor, counts: {pending, confirmed, rejected} }` · `POST /super/subscription-payments/:id/confirm` (transaction: payment `pending → confirmed`, `restaurant.paidUntil = max(now, paidUntil) + 30 days`, `past_due → active` (a `suspended` restaurant stays suspended: that is a manual decision), `periodStart/periodEnd` stored; audited `subscription.payment.confirm`; not pending → `PAYMENT_STATE_INVALID`) · `POST /super/subscription-payments/:id/reject {reason 1–200}` (`pending → rejected`; audited `subscription.payment.reject`). The payment DTOs are allowlists (`toTenantSubscriptionPayment`, `toSuperSubscriptionPayment`). Nothing is locked automatically when `paidUntil` passes.

**Group renewal (D76):** every location of a group pays its own monthly fee, **the same as the main restaurant's** (`currentFee()`: the running offer's price, else the regular fee), and each keeps its own `paidUntil`. A group owner can renew several locations in ONE payment. `GET /subscription` adds `outlets: [{ id, name, slug, subscriptionStatus, paidUntil, current }]` (the group's locations, the current one flagged; `[]` when the restaurant is not in a group). `POST /subscription/payments` takes an optional `restaurantIds: [id]` (1–50, unique; omitted = just the current restaurant, as before): every id must be a location of the caller's own group (`user.groupId` = `restaurant.groupId`) and not suspended, anything else is a plain `404`; more than the current restaurant requires a group owner; the server derives `expectedPaisa = fee × count` (never from the client); `PAYMENT_PENDING` when any covered location already has a pending payment, as payer or as covered. The payment's own `restaurantId` stays the restaurant the owner is signed into. Confirming extends **each** covered location by 30 days from `max(now, its own paidUntil)` (`past_due → active`; a `suspended` one stays suspended), writes one audit row per location and stores `periods: [{restaurantId, periodStart, periodEnd}]`. The DTOs add `covers: [{id, name}]` (super admin: with `slug`). **Package price:** when the payment covers **every non-suspended location of the group** and there are at least four of them, the server charges `expectedPaisa = groupMonthlyPaisa(fee, count)` (`utils/pricing.js`: the sum less 10% for 4–5 locations, 15% for 6–10, 20% for 11 or more, rounded to the nearest ৳100); any other choice, including a subset or a group of fewer than four, is the plain `fee × count`. Never from the client. `GET /subscription` adds `package: { discountPercent, count, totalPaisa, plainTotalPaisa } | null`, what renewing ALL non-suspended locations would cost right now (`null` when the group has fewer than four of them or the restaurant is not in a group). A suspended location is refused with `400 VALIDATION_ERROR` (path `restaurantIds`).

**Outlets (D71, a group of separate restaurant accounts):** owner-only (`requireRole('owner')`), all under `/outlets`, tenant = the CURRENT outlet from the token; the other outlets are reached only through the server-side group lookup, never by a client-supplied tenant id for reads. `GET /outlets` → `{ outlets: [{ id, name, slug, isCurrent, subscriptionStatus, paidUntil }] }` (a stand-alone restaurant returns just itself). `POST /outlets/switch { restaurantId }` → `{ accessToken, user }` plus the refresh cookie, like login; the id must belong to the caller's group, else 404; a suspended outlet is `403 ACCOUNT_SUSPENDED`; switching to the current outlet changes nothing (no audit row) but still returns a fresh session; it rewrites the user's `restaurantId`, ends the owner's live sockets, and writes `auth.outlet_switch`. `GET /outlets`, `overview`, `report` and the `copy-menu` source cover the group's non-suspended outlets only (at most 50). `GET /outlets/overview` → today's `{ outlets: [{ id, name, orders, gross, refunds, net, openTables }], totals }` (Dhaka day, integer paisa). `GET /outlets/report?from&to` → `{ from, to, totals: { orders, gross, refunds, net, averageOrder }, outlets: [{ id, name, orders, gross, refunds, net }], byDay: [{ date, orders, gross, refunds, net }] }` built by running the existing `salesReport` inside each outlet's tenant context (one definition of "sales"). `POST /outlets/copy-menu { fromRestaurantId }` → `{ categoriesCreated, itemsCreated, itemsSkipped }`; into the current outlet, merge only (a category with the same name is reused, an item with the same name in the same category is skipped), images are NOT shared (the picture reference is dropped so deleting it in one outlet cannot delete it in the other), at most 500 items, writes `menu.copy`. Super admin: `POST /super/restaurants/:id/outlets { name, slug, phone?, address? }` creates the outlet (VAT, service charge and plan copied from the source), gives both the same `groupId` and sets `groupId` on the source's owner users, in one transaction, writes `restaurant.outlet_create`; answers `201 { restaurant }`. `GET /super/restaurants/:id` and that response carry `restaurant.groupId` (string or null) and `restaurant.outlets: [{ id, name, slug }]` (the siblings, suspended ones included). `toPublicUser` gains `isGroupOwner: boolean`. No new error codes (404 `NOT_FOUND`, 400 `VALIDATION_ERROR`, 403 `ROLE_FORBIDDEN`).

**Refunds:** `POST /refunds {paymentId, orderId, amount, reasonCode, note?}` (owner/manager/cashier; `note` required for `other`; `orderId` must belong to the payment; `amount ≤ payment.amount − refundedAmount` else `409 OVER_REFUND {remaining}`; `201`, status `requested`, nothing moves) · `GET /refunds?status=&paymentId=&cursor=&limit=` (newest first) · `PATCH /refunds/:id/approve|deny {approverId, pin, note?}` from any cashier/manager/owner session: approver must be an active manager/owner of this restaurant (else `404`) and not the requester (`403 SELF_APPROVAL`, checked before the PIN so it is not a strike); wrong PIN `401 INVALID_CREDENTIALS` (3 strikes → `429 PIN_LOCKED`, 5 min); then one transaction: conditional `requested→approved|denied` (`409 REFUND_STATE_INVALID` if already decided), on approve `payment.refundedAmount += amount` guarded atomically (`409 OVER_REFUND` and full rollback if it would exceed), audit `refund.approve|deny` under the **approver** with `decidedVia` = the session user.

**Reports (owner/manager only):** `GET /reports/sales?from=&to=` (Asia/Dhaka days `YYYY-MM-DD`, inclusive, both default to today, a single bound means that one day, ≤ 366 days) → `{from,to,orders,payments,subtotal,vat,serviceCharge,gross,refunds,refundCount,net,tips,tipCount,byDay[]}` (`tips`/`tipCount`, D97: the payments' tips on the day they were paid, a separate figure that is **not** inside gross or net) with every day present (zeros when quiet). Sales = orders that are `paid`, on the day they were paid; refunds = **approved** refunds on the day they were approved; `net = gross − refunds` (a day can be negative). `GET /reports/top-items?from=&to=&limit=` (1–50, default 10) → `{items:[{menuItemId,name,qty,revenue}]}` ranked by units then revenue (revenue before VAT/service; name = the latest one sold). **Audit (owner/manager only):** `GET /audit?action=&actorId=&from=&to=&cursor=&limit=` newest first (`limit` ≤ 100) → `{items:[{id,action,entity,entityId,actorId,actorName,actorRole,before,after,ip,createdAt}], nextCursor}`; keys that look like secrets (hash, token, secret, password, pin, totp) are stripped from `before`/`after`; only this restaurant's rows (platform rows never).

**Delete a restaurant (D82, superadmin):** `DELETE /super/restaurants/:id { confirmSlug }` → `200 { deleted: true, counts }`. The body's `confirmSlug` must equal the restaurant's code (`400 VALIDATION_ERROR`). Only a restaurant that **never paid** and is **not in an outlet group** can go: `plan` is `free`, `paidUntil` is empty, no confirmed subscription payment, no `groupId` (else `409 NOT_DELETABLE`, suspend it instead). It removes the staff and their refresh tokens, categories, items, tables, sessions, orders, payments, refunds, calls, PIN-attempt rows, counters, subscription payments and the restaurant's own audit log (raw collection handles: the tenant filter and the audit log's no-delete guard do not apply here, deliberately), then the restaurant record last; steps are idempotent so a failed run is finished by running it again (no transaction: a big restaurant would not fit in one). Sessions and live sockets end first. One platform audit row `restaurant.delete` (restaurantId null) keeps the name, code, plan and the counts. Uploaded pictures are left to the weekly `clean-orphan-images` job. On the super restaurant page (S3) the *রেস্টুরেন্ট ডিলিট* button shows only for a never-paid stand-alone restaurant and opens a dialog that lists what goes and asks for the code to be typed.

**Contact form (D43):** `POST /public/contact {name, phone, email?, restaurantName?, message, lang?: bn|en, website?}` (no auth; the `website` field is a trap: when it is non-empty the server answers `201` and stores nothing) → `201 {received: true}`; never echoes the input. `400 VALIDATION_ERROR`; `429 RATE_LIMITED` (5 per hour per address). An identical submission (same phone and message) within 10 minutes is accepted but stored once. **Inquiries (superadmin only):** `GET /super/inquiries?status=new|read|handled&limit&cursor` → `{items, nextCursor, counts:{new, read, handled}}` (every item carries `source: contact|chat`, D79); `PATCH /super/inquiries/:id {status: new|read|handled}` → `{inquiry}` (`404 NOT_FOUND` if missing).

**Site chat (H11, D79).** On every public marketing page (not the guest menu, not the staff or admin apps; it is loaded lazily so the guest first-load budget is untouched) a round chat button sits bottom-right (never bottom-left; clear of the footer's legal row and any scroll-to-top control on phones). It opens a panel (a bottom sheet on phones) headed by the RestoQR mark, *RestoQR সহায়ক* and a line saying plainly that it is an automated assistant. **1) Start form:** *নাম* (2–80) and *ফোন* (BD mobile or 8–15 digits), a one-line consent (*আপনার নাম ও ফোন শুধু আপনার প্রশ্নের উত্তর দিতে সংরক্ষণ হবে; প্রাইভেসি পলিসি*), a *শুরু করুন* button; the visit's name and phone are kept in `sessionStorage` for the tab only. Submitting calls `POST /public/chat/start {name, phone, lang?, website?}` (same name and phone rules and honeypot as the contact form: a filled trap field answers `201` with a token that is refused on the first question, and stores nothing), which saves an `inquiries` row (`source: 'chat'`, message `Chat started`, so the super admin sees the lead in the inbox; the same name and phone starting again within 10 minutes reuses the row) and returns `201 {chatToken}` (a signed 2 h token binding the tab to that lead; no account; `429 RATE_LIMITED` at 10 starts per hour per address). **2) Conversation:** a greeting, then quick-question chips (price and offer, what RestoQR is, how an order works, bKash/Nagad payment, outlets, setup fee, offline, privacy, how to start); a chip is answered **from fixed text in the app's strings, with no AI call** (free and exact; prices come from the live offer endpoint and `lib/pricing.js`). A typed question goes to `POST /public/chat/message {chatToken, message, history?, lang?}` (`200 {reply}`, or `200 {reply: null, unavailable: true}` when there is no key or the model fails, times out, is blocked or answers nothing; a bad, tampered or expired token is `401 TOKEN_INVALID` and the panel offers to start again) and is answered by the model (Gemini, `GEMINI_API_KEY`, server side only), grounded by a system prompt built from the same fixed facts; it answers in the user's language, short, never invents a price, a feature or a promise, and when unsure says so and offers the human. The bot never receives the visitor's name or phone. **3) Human:** a permanent *প্রতিনিধির সাথে কথা বলুন* action opens WhatsApp (`wa.me/<VITE_CONTACT_PHONE>` with the typed question prefilled) and a *কল করুন* link; they show only when `VITE_CONTACT_PHONE` is set. If `GEMINI_API_KEY` is missing, the AI call fails or is rate-limited, the panel still works: chips answer, and a free question gets *এই মুহূর্তে সহায়ক উত্তর দিতে পারছে না, প্রতিনিধির সাথে কথা বলুন* with the WhatsApp button. Limits: message 2–500 characters, only the last 6 turns of `history` are sent (older ones are dropped, each turn is cut to 600 characters, at most 20 may be posted), 8 messages per chat token per minute, 30 per IP per hour, 1 600-token answer cap, 12 s model timeout. The panel is a dialog (focus trapped, `Esc` closes, the log is a polite live region), keyboard and screen-reader complete; the button has an accessible name; reduced motion = no bounce. Strings in a new i18n area `chat`, bn and en. **Built (frontend, `features/chat/`):** the panel sends `history` as `[{role: 'user'|'assistant', text}]` (last six turns: typed questions, the model's replies and the chips' fixed answers as plain text; never the greeting or an error; each text cut to 500 characters) and `lang`; `{ reply }` is shown, `{ unavailable: true }`, a network error, 429 or 5xx show the fixed hand-off message (with the WhatsApp button inline, or a link to `/contact` when no number is set), and a **401 clears the token and shows the start form again with the name and phone filled in and the typed question put back in the box** (no error shown). The launcher steps aside while the mobile nav sheet is open and on phones while its own panel is open; an assistant message that lands while the panel is closed turns on a small dot and the button name says so. Chip answers wait 400-700 ms behind the typing dots (none under reduced motion). The chip answers take the live offer from `usePublicOffer` (struck regular price beside the offer price), the setup and extra-outlet figures from the pricing page's own strings and the package tiers from `GROUP_DISCOUNT_TIERS`. Visitor text and model text are drawn as plain text (no markdown, no HTML).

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
| `/` **H1** | Home (short) | hero (promise, **লগইন**, *কীভাবে কাজ করে*, three product cards with real dish photos) · the four steps in one line each · who gets what in one line each · **every screen** (ten sample-data cards: dashboard, order tracker, waiter's tables, tables and QR, menu, report, refunds, audit log, staff, settings) · three feature highlights · the price line · closing call to action. Every block links to its full page. · a **"connects to"** section (D70): payments, delivery apps, receipt and token printers, every line marked *চালু* (works today) or *আসছে* (planned) |
| `/features` **H2** | Features | every feature as its own row with a true-size interface fragment (offline, money, refund, audit, separate screens, Bangla, install as an app) · the same **"connects to"** section (D70) |
| `/how-it-works` **H3** | How it works | the pinned four-stage walk-through with the live order ticket; the five roles and what each one gets |
| `/pricing` **H4** | Pricing | the one price line the owner approved (D29), what it includes, what it does not (no commission, RestoQR never holds money), the one-time setup fee and the extra-outlet fee as two cards (D70), **four packages as cards by number of outlets (D80): Starter (1) highlighted, Growth (2–3), Business (4–10), Max (11+), cheapest first; each shows the regular price struck through while an offer runs, the per-outlet monthly price at the live fee, example totals, setup totals and its own bullets; Starter links to `/register`, the others to `/contact` (the super admin opens extra outlets, D71); below them the features common to every package and the discount rules; every figure from `groupMonthlyPaisa` / `groupDiscountPercent` in `lib/pricing.js`**, how the monthly price is paid (bKash or Nagad with their logos, then the TrxID, then a hand check; the pay number is shown only inside the owner's account, D69), and the questions people ask (FAQ, incl. "how do I pay") A comparison with MenuTiger, RestroGreen and HisabPlus (D87; their own pages only, dated, no logos; also a short version on `/`). Every public page shows a scroll-progress bar; photo strips drift (parallax) and the closing card grows in, all off under reduced motion. |
| `/about` **H5** | About | what RestoQR is and is not, the honest limits, who it is for. No invented team, numbers, logos or testimonials. |
| `/contact` **H6** | Contact | the phone/WhatsApp buttons (only when `VITE_CONTACT_PHONE` is set) **and the contact form** (D43): *নাম* (required, 2–80), *ফোন* (required, 8–15 digits; spaces, `+`, `-`, `()` allowed), *ইমেইল* (optional), *রেস্টুরেন্টের নাম* (optional, ≤ 80), *বার্তা* (required, 10–1000), plus a hidden trap field (`website`, off-screen, `tabindex=-1`, `autocomplete=off`; real people never fill it). Submit → `POST /public/contact`. States: idle · submitting (button disabled, label `common.loading`) · success (the form is replaced by a confirmation: "ধন্যবাদ, আমরা শিগগির যোগাযোগ করব", with the phone/WhatsApp buttons if configured) · field errors (`VALIDATION_ERROR` `details[].path`, text kept) · `429 RATE_LIMITED` ("কিছুক্ষণ পরে আবার চেষ্টা করুন", text kept) · network error (retry, text kept). Nothing is emailed. |
| `/privacy` **H7** | Privacy Policy | plain-language text of what RestoQR keeps (accounts, restaurant records, the contact form), why, cookies and browser storage (refresh cookie, language/theme, offline outbox), the kinds of provider it relies on (hosting, database, image storage, optional error monitoring), **by category only: no vendor or technology names are published (D45)**, security, retention (contact messages: 12 months after handled), the reader's rights, how changes are announced; a contents list, a *last updated* date, a *contact us* button. Linked from the footer only (D44). Strings: `marketing.legal.privacy`. |
| `/terms` **H8** | Terms and Conditions | the service (and that RestoQR does not hold money), accounts, price (৳1,999/month, or the running offer's price; first 30 days free; ৳5,000 one-time setup; +৳1,000 one-time per extra outlet, added to the setup; every outlet also pays the same monthly price as the main restaurant, each with its own period; D70, D74, D76), the customer's data and content, rules of use, VAT/tax (the restaurant's duty), availability, limits of liability, closing an account, changes, governing law (Bangladesh), contact; same layout as `/privacy`. Linked from the footer only (D44). Strings: `marketing.legal.terms`. **Both texts are drafts written from the product's real behaviour; a Bangladeshi lawyer must review them before real customers sign up.** |
| `/guest-privacy` **H9** | Privacy Policy for ordering at a restaurant (D73) | for a restaurant's **guests** who scan a table QR: what an order keeps (table, items, the short note, status, the bill, what the cashier records when paying: method, amount, TrxID; a waiter call, deleted after 30 days), what is **not** kept (no name, phone, email or address; never a PIN or card detail; RestoQR holds no money), who sees it (only that restaurant's staff; RestoQR runs it on the restaurant's behalf), what stays in the browser (the table's temporary key, the cart, language/theme; no advertising cookies), the hosting providers and ordinary server logs, retention, rights (ask the restaurant first), changes, contact; same layout as `/privacy` with its own *last updated* date. Linked from the footer only. Strings: `marketing.legal.guestPrivacy`. |
| `/guest-terms` **H10** | Terms for ordering at a restaurant (D73) | how an order works (it waits for the waiter's check; the guest can cancel only while it is still `placed`, after that the manager), price/VAT/service charge (the server's figure is the bill), paying the cashier (cash, bKash or Nagad; TrxID; RestoQR holds no money; refunds only with a manager's or owner's PIN), food, allergies and quality (the restaurant's duty), rules of use, what to do when the service is down (the waiter takes the order by hand), limit of liability, changes, contact. Linked from the footer only. Strings: `marketing.legal.guestTerms`. **Drafts written from the product's real behaviour; a Bangladeshi lawyer must review them (as for H7 and H8).** |

- **Actions:** *লগইন* → `/login`; header links → the six pages; the footer (a full-orange field: the logo in a white tile, *কথা বলুন* → `/contact`, call/WhatsApp when configured, the six pages, login, language; below, a bottom row with the four legal links on the left, *প্রাইভেসি পলিসি* → `/privacy`, *শর্তাবলি* → `/terms`, *রেস্টুরেন্ট প্রাইভেসি* → `/guest-privacy`, *রেস্টুরেন্ট শর্তাবলি* → `/guest-terms`, and on the right *উপরে ফিরে যান* and the © line; then the name once more very large. The sample-photo credit line was removed in D73; the photos are CC0, which needs no credit, and their source stays in `public/brand/dishes/CREDITS.md`) → the pages above (client-side navigation); *যোগাযোগ করুন* → `tel:`/`https://wa.me/` link; theme and language toggles as on `/login`. Skip-to-content link on every page.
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

#### C0 Scan a table QR `/r/scan` (D99)
- **Who/why:** a guest who installed the guest app (Chrome on Android offers "Keep it as an app" on the scan screen, below the dishes on the menu C1, and on the order tracking page). The installed app (manifest `guest.webmanifest`, scope `/r/`) opens here, not on `/login`.
- **Flow:** tap "ক্যামেরা চালু করুন" (nothing starts by itself) → rear camera → the browser's `BarcodeDetector` reads a QR every 250 ms → a RestoQR table or takeaway QR opens C1 for that table. Frames never leave the phone; the camera is released on leaving.
- **Rules:** only the path `/r/<slug>/t/<token>` of the scanned address is used, on this site; any other code shows "এটা RestoQR টেবিলের QR না" and scanning goes on.
- **States:** idle · starting · scanning (corner brackets + a sweeping band, off for reduced motion) · camera permission refused (how to allow, retry) · camera error (retry) · no reader on this phone (iPhone Safari: "use the phone's camera app", no button).
- **Not here:** iPhone Safari cannot read QR in the page (no `BarcodeDetector`); the guest scans with the phone's camera app, as before.

#### C1 Menu `/r/:slug/t/:token`
- **Data:** restaurant name/logo, table label, categories + items (available flag), `ordersEnabled`.
- **Layout (mobile-first):** sticky header (logo, table chip "টেবিল ৫", language toggle; on the **takeaway link** (D98) the chip says "টেকঅ্যাওয়ে", there is no waiter-call button, the cart says no money is due now, and the order page shows a big order-number ticket with the counter wording (the phone keeps a visitor id, so a closed tab can reopen its order), polls instead of a live room, and has no bill button) → category chips (horizontal, sticky) → item list (thumbnail 400×300, name, price, "শেষ" badge if unavailable) → sticky bottom bar "কার্ট দেখুন · ৳xxx · N আইটেম" when cart non-empty → floating "ওয়েটার ডাকুন".
- **Actions:**
  - Tap item → **C2 sheet** (bottom sheet): image, description, **allergens** (a warning banner "অ্যালার্জি: দুধ, চীনাবাদাম।", only when the owner set any; D93), variant radio, quantity stepper, note (≤120 chars), `Add to cart` (disabled if unavailable).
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
- **Rating (D94):** once the order is `served` or `paid`, a card "খাবার কেমন লাগল?" with five stars; picking one reveals an optional comment (≤ 300) and `পাঠান` → `POST /public/orders/:id/feedback`. Then "ধন্যবাদ!" with the stars given; the choice is remembered on that phone so it is not asked twice. A second send returns the first rating (200). Allowed with a table token whose party has since paid; another party's or restaurant's order is a 404.
- **Ready-time estimate (D93):** while `confirmed` or `preparing`, a pill "প্রায় N মিনিটে তৈরি হবে" with N = `etaMin` minus the whole minutes since `confirmedAt` (refreshed every 30 s); at 0 or less it says "আর একটু সময় লাগছে। রান্নাঘর কাজ করছে।". Not shown without `etaMin` (no dish has a prep time), before confirmation, or after `ready`. An estimate, never a promise.
- **Rejected:** red card with reason text (from code) + `কার্ট এডিট করে আবার অর্ডার দিন` → C3 with the rejected items pre-loaded.
- **Cancelled:** neutral card "অর্ডার বাতিল হয়েছে".
- **Action:** `বাতিল করুন` visible only while `placed`.
- **States:** loading · live · stale (socket down: badge "লাইভ আপডেট বন্ধ, রিফ্রেশ হচ্ছে") · not found.

#### C-ERR Invalid / expired QR
Card: "এই QR কোডটি কাজ করছে না" + "টেবিলের QR আবার স্ক্যান করুন বা ওয়েটারকে ডাকুন". No retry button (token cannot self-heal). The one exception is a session that merely ended (the table token expired while the page was open): that card has a retry, because opening the link again starts a new session.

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
- **Token print (D75):** every ticket has a **টোকেন** button (any status) that prints that order through the browser: order no, table, time, each line (quantity, name, variant, the line's note) and the table's note, no prices. The header has the same *কাগজ* select as X2 (৮০ / ৫৮ মিমি / A4, saved on the device). The token is drawn into `<body>` only for the print and removed on `afterprint`.
- **Sound:** a visible toggle **শব্দ চালু করুন / শব্দ বন্ধ করুন** in the board header. On `order:confirmed` a clipped three-blip triangle tone (784 Hz, ~0.6 s, near full level) plays (different from the waiter's twice-repeated rising chime and the cashier's twice-repeated falling one, so one person between screens can tell them apart). Same rules as W1: off until pressed (browsers need a gesture), choice remembered per role (`kitchen.sound`), a line under the button says the state in words, and when it was remembered but the browser has not allowed audio yet it says "ব্রাউজার শব্দ আটকে রেখেছে — স্ক্রিনে একবার ট্যাপ করুন" (the first tap unlocks it).
- **Sold-out switch:** header button **মেনুর আইটেম শেষ/আছে** opens a dialog: search box, a **শুধু শেষ** filter chip, a count ("N টি আইটেম শেষ"), and the orderable menu items grouped by category, each with a switch আছে/শেষ (≥ 48 px). Flipping is instant and optimistic via `PATCH /menu/items/:id/availability {isAvailable}` (owner, manager, kitchen); on error only that switch goes back and a toast says why. Needs the server: offline the switches are disabled with a line explaining it. Hidden items and items of a switched-off category are not listed. The menu is fetched only when the dialog opens.
- **States:** empty "কোনো অর্ডার নেই" · socket down (red top strip "সংযোগ নেই — অর্ডার আসছে না হতে পারে" + auto backfill on reconnect) · Wake Lock acquired.

### 4.5 Cashier

#### X1 Open tables `/staff/cashier`
- **Takeaway orders (D98):** each takeaway order is its own row, titled *টেকঅ্যাওয়ে · অর্ডার #N* with the number in the tile, and is billed and paid alone (a payment closes only that order's bill). The screens of the waiter, kitchen and cashier call it *টেকঅ্যাওয়ে*, never *টেবিল টেকঅ্যাওয়ে*. A new takeaway order always waits for the waiter or cashier to accept it.
- List of `open|billing` sessions: table, order count, running total, age. Search by table. Empty: "কোনো খোলা টেবিল নেই".
- **Sound:** toggle **শব্দ চালু করুন / শব্দ বন্ধ করুন** in the page header (same rules as W1; flag `cashier.sound`). When a table asks for the bill (`call:new` with `type: 'bill'`, which the server already delivers to cashiers: cashier is in the `waiters` room) a falling two-note tone plays and a toast "টেবিল N বিল চাইছে" stays until dismissed. Plain waiter calls are ignored. The alert is also mounted on X2, where the toggle is not shown.
#### X2 Bill & pay `/staff/cashier/sessions/:id`
- **Layout:** order list with statuses (non-`served` flagged "এখনো পরিবেশিত হয়নি" — cashier may still bill after manager override flag) → subtotal, VAT (`vatPercent`), service charge, total → payment method segmented control (labels: **ক্যাশ** / **বিকাশ** / **নগদ (Nagad)** / **কার্ড** — never label cash "নগদ", it collides with the Nagad brand; values `cash|bkash|nagad|card`) → **tip (D97):** chips *টিপ নেই* / *5%* / *10%* / *অন্য পরিমাণ* (a typed amount in taka, at most the bill; the line *বিল + টিপ* shows the sum the guest hands over) → fields: cash `tendered` (must cover bill + tip; change is counted from bill + tip; *ঠিক টাকা* fills bill + tip), bKash/Nagad `TrxID` (required, 8–12 alphanumeric, uppercase) → `পেমেন্ট নিন`. The request carries `tip` (paisa) only when above 0, and the idempotency key changes whenever the tip changes. A collapsed **জনপ্রতি ভাগ করুন** calculator (2–20 people, bill + tip) shows each share; when the bill does not divide, the first people pay one paisa more, and it states that the payment is recorded once. It sends nothing. The printable bill lists the tip after the total when there is one.
- **Actions:** `POST /sessions/:id/bill` (recompute) on open; `POST /payments` with `idempotencyKey` (UUID persisted for the screen) → success: orders `paid`, session closes → printable bill (`window.print()` of a plain bill view) → X1. **Paper (D75):** a *কাগজ* select beside *বিল প্রিন্ট* (৮০ মিমি রসিদ default / ৫৮ মিমি রসিদ / A4), saved on this device only (`localStorage` `restoqr.printPaper`, no API); on 80 or 58 the bill names its own CSS page (80 or 58 mm wide, 100 to 297 mm tall by length; longer runs on to a second page) and is set to the roll's printable width (72 or 48 mm); on A4 it keeps the document's page.
- **Refund:** per paid order `রিফান্ড চাই` → dialog (amount, reason code, note) → `POST /refunds` → status chip "ম্যানেজারের অনুমোদনের অপেক্ষায়". Approval happens inline on the same device: `ম্যানেজার পিন` modal (pick approver from the manager/owner list, enter PIN on a masked keypad) or on **A5** by a logged-in manager.
- **States:** offline (screen read-only, banner "বিলিং-এর জন্য ইন্টারনেট দরকার") · `DUPLICATE` trxId ("এই TrxID আগেই ব্যবহার হয়েছে") · amount mismatch (server rejects; UI re-fetches).

### 4.6 Manager / Owner (admin)

#### A0 `/admin` Dashboard — today: orders, gross, refunds, open tables, pending refund approvals badge; **yesterday strip** (orders, sales, net of the previous Dhaka day from the same 7-day report, plus "so far N% of yesterday" when yesterday had sales; D93); quick links.
#### A1 Menu `/admin/menu`
- Left: category list (drag/↑↓ reorder, active toggle, add/edit). Right: items of selected category: thumbnail, name, price, availability switch (instant, optimistic, `menu:updated`).
- Actions: `+ আইটেম` → A2; delete (confirm dialog; soft-delete if item appears in any order → `isActive=false`).
- Empty: "প্রথম ক্যাটাগরি যোগ করুন".
#### A2 Item editor `/admin/menu/items/:id` (`new` for create)
- Fields: nameBn* , nameEn, descriptionBn, price*, category*, prep time, tags, variants (name + price delta, add/remove), availability, image.
- Image flow: choose file → client resize (max 1600 px, target < 1 MB) → `POST /uploads/sign` → direct Cloudinary upload (progress bar) → save item with `{publicId,url,width,height,version}`; replace → old image destroyed server-side.
- Validation per field (Zod mirror); price > 0; unsaved-changes guard on navigation.
#### A3 Tables `/admin/tables`
- Table list (label, section, capacity, active). **Takeaway link (D98):** header button *টেকঅ্যাওয়ে লিংক চালু করুন* until one exists (one per restaurant, fixed name); its tile shows the QR, a *লিংক কপি করুন* button, no seats and no edit. Actions: add/edit, deactivate, `QR নতুন করুন` (confirm: "পুরনো প্রিন্ট করা QR আর কাজ করবে না"), `QR শিট প্রিন্ট` → A4. `ক্লায়েন্ট প্রিভিউ` opens a dialog with a phone frame that shows what a customer sees after scanning (restaurant header, first table's label, category chips, the first category's dishes with the owner's real photos, names and prices). It is a read-only drawing built from the owner's own menu data, not the live customer page, so nothing in it can place an order; a second button opens the real page in a new tab (an order placed there is a real order). Needs at least one active table.
#### A4 `/admin/tables/print` — A4-page grid, each cell: restaurant name, table label, QR (encodes `https://app.<domain>/r/{slug}/t/{qrToken}`), "স্ক্যান করে অর্ডার করুন". `@media print` rules; `Print` button. **Link origin rule (owner, 2026-12-25):** the origin is `VITE_PUBLIC_APP_URL` when it is a real http(s) address, otherwise the address the admin was opened from. So on the live site the QR always carries the live address; `localhost` only appears while developing on this computer (with a screen-only warning). A configured value that is `localhost` on a real host, the `YOUR-DOMAIN` placeholder, or not an http(s) URL is ignored.
#### A5 Refunds `/admin/refunds` — pending list (order, amount, reason, requester, age); `অনুমোদন` → approver + PIN modal (approver preselected to self; numeric keypad, masked); `বাতিল` → note + PIN. Approved/denied history tab.
#### A6 Reports `/admin/reports` — date range (today/7d/30d/custom, Asia/Dhaka) → cards (orders, gross, VAT, service, refunds, net) + a line *টিপ: N টি পেমেন্টে মোট ৳… (বিক্রির হিসাবের বাইরে)* only when tips exist (D97) + top-items table. Empty range: "এই সময়ে কোনো বিক্রি নেই".
#### A7 Audit `/admin/audit` — table (time, actor, action, entity, summary), filters, row expand shows before/after JSON (read-only, no export in MVP).
#### A8 Staff `/admin/staff` (owner) — list; add (name, role, email+password **or** PIN); reset PIN; deactivate. PIN uniqueness checked server-side.
**Edit** (owner only): rename and change role in a dialog. A role may only change inside its login group — waiter ↔ kitchen (PIN) and cashier ↔ manager (email); never to or from `owner`/`superadmin`, and the owner's own role is fixed (`400 VALIDATION_ERROR`; to move someone across groups, add a new account). A role change ends the person's sessions at once (refresh tokens revoked, sockets dropped) and is audited as `user.update`.
#### A9 Settings `/admin/settings` (owner) — name, logo, phone, address, VAT %, service %, `requireWaiterConfirm`, `ordersEnabled`. Each change audited.
**Logo:** choose JPG/PNG/WebP → shrunk in the browser to 512 px → signed upload (`POST /uploads/sign {kind:'logo'}`, owner only) → saved at once with `PATCH /restaurant {logo}`; Remove sends `logo:null`. Progress, retry and a "not configured" note follow the menu-image field (A2).

#### A11 Outlets `/admin/outlets` (owner, D71) — nav entry *আউটলেট*, shown to every owner; with one outlet it explains the group and how to add one, with two or more it is the group's home. **Header switcher** (every admin page, group owners with ≥ 2 outlets only): a menu with the current outlet's name; choosing another outlet calls `POST /outlets/switch`, replaces the in-memory access token, clears the query cache and lands on `/admin`. **Combined sales**: a period switch (আজ · ৭ দিন · ৩০ দিন) over `GET /outlets/report` — totals (orders, gross, refunds, net, average order) and one ranked row per outlet (name, net, orders, a flat bar for its share of the total, no chart library). **Per-outlet rows** also show today's numbers from `GET /outlets/overview` (orders, net, open tables) and two actions: *এখানে যান* (switch) and *এই মেনু এখানে কপি করুন* (copy that outlet's menu into the CURRENT outlet, `POST /outlets/copy-menu`; merge only, never deletes or overwrites; a confirm dialog says so and the result reads *N টা ক্যাটাগরি, M টা আইটেম যোগ হয়েছে, K টা আগে থেকেই ছিল*). **Add an outlet** is not self-service: a card says each extra outlet adds ৳1,000 once to the setup, and pays the same monthly price as the main restaurant (D74, D76), the setup billed by hand, with a button to the contact page. Errors: a restaurant outside the group is a plain 404 (never 403); copying from the current outlet is a 400. A switch moves the whole account, so another device of the same owner is signed back in at the new outlet on its next refresh. Super admin: the restaurant detail (`/super/restaurants/:id`) gets an *আউটলেট যোগ করুন* dialog (name, code, phone, address; VAT, service charge and plan start as the source's) and a *গ্রুপ* line listing the sibling outlets.

#### A10 Subscription `/admin/subscription` (owner, D67, D68) — nav entry *সাবস্ক্রিপশন*. A status card (plan, `paidUntil` with the days left; red "মেয়াদ শেষ" when past, yellow when ≤ 7 days, a neutral line when no payment has ever been confirmed). Below it the pay area, a gateway-style panel (D68, `03 §2.5`): a header with the fee (large; the regular price struck through while a site offer runs; "৩০ দিনের জন্য"); **two radio cards, bKash and Nagad, always both visible** (logo, name, one-line hint; real radio group with arrow keys; the chosen one gets the wallet's colour ring); then the **themed panel**, same layout for both wallets with only the colour and copy changing: a solid band (logo, "বিকাশে পাঠান" / "নগদে পাঠান", the amount to send), a **three-step guide** (1 open the app and choose Send Money, 2 send exactly the fee to this number, 3 copy the TrxID from the confirmation message), the **pay number** large with a copy button (the same number for both), the **TrxID** and the **number it was sent from**, an honesty line (the money goes straight to RestoQR's own number, no card details are taken, it is confirmed by hand after checking the TrxID) and the submit button in the wallet's colour. After submitting, the choice and form are replaced by "যাচাইয়ের অপেক্ষায়" (in the wallet's colours) until the super admin decides. Below, the last payments with the wallet's logo, status badges (অপেক্ষায় / নিশ্চিত / বাতিল, with the reject reason). **States:** offline (read-only, banner) · no pay number (`PAYMENTS_NOT_CONFIGURED`: contact line, form disabled) · `PAYMENT_PENDING` · `DUPLICATE` on the TrxID field · loading skeleton · empty history. **Group renewal (D76):** when `outlets.length ≥ 2` the pay area opens with *কোনগুলো নবায়ন করবেন*: one checkbox row per location (name, a *এটা* tag on the current one, the state: red *মেয়াদ শেষ*, yellow *N দিন বাকি* when ≤ 7, neutral otherwise or *কখনো দেওয়া হয়নি*; a suspended location is shown disabled) and three quick choices, *সব আউটলেট*, *শুধু মেয়াদ-শেষ বা ৭ দিনের কম বাকি*, *শুধু এটা*. Everything checked by default. The header shows `n × fee = total` (the regular price struck through while an offer runs), the wallet band and step 2 show the total to send, and at least one location must be checked. The request carries `restaurantIds` only when the choice is not just the current restaurant. The history rows say *N টা আউটলেট* with the names.

#### A13 Guest feedback `/admin/feedback` (owner, manager; D94)
- **Data:** `GET /feedback/summary` (count, average to one decimal, count per star) and `GET /feedback?limit&cursor` (newest first, 20 a page, `আরও দেখুন` loads the next).
- **Layout:** one card with the average (large) and five bars scaled to the most common rating, then the rows: stars, the guest's words (or "কিছু লেখেননি"), date, `অর্ডার #N · টেবিল X`. The bars are SVG; the same numbers are written beside each bar.
- **States:** loading skeleton · empty ("এখনো কোনো মতামত আসেনি", no chart) · list error with Retry. No reply, delete or export: it is read-only. No name, phone or address exists on a rating.

#### A12 Restaurant guide `/admin/guide` and the first-run guide on `/admin` (owner, manager for the guide page; D77)
- **First-run guide (owner only).** On `/admin` a *শুরু করুন* card with a progress meter and a checklist built from data the app already loads (no new API): (1) the menu has at least one active, available item (`GET /menu/items`), (2) at least one active table (`GET /tables`), (3) the QR sheet was printed (the owner ticks this one; it cannot be known), (4) at least one active staff member besides the owner (`GET /users`), (5) a first order exists (`GET /orders?limit=1`; the button opens the waiter's *new order* screen, `/staff/waiter/new`). All four reads are existing owner-visible routes, no new endpoint. The card and the bar stay hidden until all four have answered (a failed read never makes the app guess), and nothing is fetched once the guide is closed. Each step has a title, one plain sentence and a button that opens the page where it is done. While the checklist is incomplete and not dismissed, every admin page except the dashboard itself (where the card already says it) shows a slim *পরের ধাপ* bar (the next undone step, a link, *বন্ধ করুন*) and the matching nav entry gets a soft ring and tint (class `guide-nudge`; it breathes three times when it appears, never endlessly, and not at all under reduced motion; a screen reader hears *(পরের ধাপ)* after its name, so colour is not the only cue). The *new order* step has no nav entry, so nothing is ringed for it. When all five are done the card shrinks to one calm line (no confetti) and the bar goes away. Dismissal and the ticked QR step live in `localStorage` per user and restaurant (`restoqr.guide.<userId>.<restaurantId>`); the guide page shows *গাইড আবার খুলুন* while it is closed. Nothing is sent to the server. The guide has a nav entry (*গাইড*, the rocket 3D icon) for the owner and the manager; only the owner has the checklist.
- **Guide page (the manual).** A contents list (sticky on desktop) and one section per topic, written for a restaurant owner who has never seen the product: the first five steps · who does what (the roles) · menu and photos · tables and the QR sheet · staff and PINs · how an order travels (guest, waiter's check, kitchen, served, bill) · the waiter's screen · the kitchen board and the token · the cashier: cash, bKash, Nagad, the TrxID, receipt paper · refunds (the cashier asks, the manager or owner approves with their own PIN) · reports and the audit log · settings (VAT, service charge, logo, waiter confirmation) · outlets (one login, switch, combined report, copy a menu) · **subscription and prices** (monthly price, the running offer, the one-time setup, the extra-outlet setup, the package price when every outlet is renewed together, how to pay by bKash or Nagad, renewing one, several or all) · when the internet is down · when something goes wrong · how to reach us. Prices are read live (`usePublicOffer`: the running offer's price, else the regular price; the regular price falls back to ৳1,999 when the offer endpoint cannot be reached), the package tiers from `GROUP_DISCOUNT_TIERS`/`groupMonthlyPaisa` in `lib/pricing.js`; the one-time setup (৳5,000) and the extra-outlet add-on (+৳1,000) are the price card's constants because no endpoint serves them; the pay number or any phone number is never printed in the guide (it says the number is on the Subscription page). *আসছে* (no dates) marks the card payment gateway, direct no-dialog thermal printing and bulk price edit across outlets. Links *… খুলুন* at the end of a topic open the page it explains (owner-only pages are not offered to a manager). On a phone the contents is a button that opens the list; from 1280 px it is a sticky rail with the current topic marked by a bar and a bolder weight (and `aria-current`). Strings live in a new i18n area `guide`, bn and en, as arrays of blocks (paragraph, heading, numbered steps, list, tip, careful, coming, question-and-answer, price table, discount tiers).
- **PDF.** *PDF ডাউনলোড* opens the browser's print dialog on a print layout of the whole manual (the dialog's *Save as PDF*), with the page title set to `RestoQR-গাইড-<restaurant name>` (restored on `afterprint`) so that is the suggested file name; the browser's own Print command prints the whole manual too (`beforeprint`). The layout is mounted only while printing (`data-print-guide`; everything else is hidden by the same `body:has(...)` pattern as the kitchen token). A4 portrait, 14 mm margins (named `@page guide`); page 1 is a cover (RestoQR mark, *ব্যবহার নির্দেশিকা*, the restaurant's name, *ডাউনলোড করেছেন* name (role), date and time in Asia/Dhaka, the list of topics); from page 2 one table whose `thead` (mark and restaurant name) and `tfoot` (*ডাউনলোড করেছেন: <name> (<role>) · <date time>*) repeat on every page; headings keep with what follows and steps, notes and price rows do not split. The page number is a CSS `@bottom-right` margin box: it prints in current Chrome and Edge and is simply absent where the browser lacks margin boxes (the footer line remains). Prices are those of the moment of download. Only the signed-in person's own name and role are printed. No PDF library is added (the locked stack, `04 §1`; the browser also shapes Bangla correctly). The button's helper text says the dialog will ask where to save.
- **Strings and a11y.** Every string via `t()` in both languages; the page has one `h1`, headings in order, a skip target, focus management like the legal pages; the first-run bar is a polite live region only when the step changes.
### 4.7 Super admin
- **S1** list restaurants (name, slug, plan, status, created); `+ নতুন`. A brand-tint hero band (3D icon, title, one line, `+ নতুন`, the plans of the loaded restaurants as counts), four stat tiles with 3D icons (total, active, suspended, new messages → `/super/inquiries`), state filter chips (shown from two states up, client-side over the loaded pages), and one card per restaurant with a status-tinted band, the logo tile, status and plan, phone, joined date, **বিস্তারিত** and suspend/reactivate (D58).
- **S2** onboard: name, slug (auto from name, editable, uniqueness check), VAT/service, owner name/email/temporary password (forced change on first login — to build) → creates restaurant + owner in one request.
- **S3** detail: suspend/unsuspend (confirm) and a read-only look inside the restaurant (D59): overview (today's sales, counts), menu, tables (no QR), staff, refunds, reports, audit log. Nothing on these tabs changes data.
- **S4** inquiries (D43): the contact-form inbox. Nav entry *যোগাযোগের বার্তা* with a count of **new** ones. `GET /super/inquiries?status=` (tabs *নতুন* · *পড়া হয়েছে* · *সম্পন্ন* · *সব*, newest first, cursor pagination) → rows with name, phone, restaurant name, the first line of the message, time, a status chip. Opening a row shows the full message, email if given, and the buttons *ফোন করুন* (`tel:`), *WhatsApp* (`https://wa.me/<digits>`; a Bangladesh number starting `01` is turned into `8801…`), *পড়া হয়েছে*, *সম্পন্ন* → `PATCH /super/inquiries/:id {status}`. Opening a **new** inquiry marks it read automatically (one PATCH). States: loading (skeleton) · loaded · empty per tab ("কোনো বার্তা নেই") · error (retry). The message is plain text (React escapes it; never rendered as HTML).
- **S5** offer (D63): nav entry *অফার*. A status banner (running until a date, or not running), then three cards: **prices** (regular and offer, taka; the offer must be lower), **when it ends** (a date-time field, quick picks 3 / 7 / 14 / 30 days, at most 90 days ahead) and **the offer's name** (optional Bangla and English; empty shows *সীমিত সময়ের অফার*). Beside the form a live **preview** draws exactly what the website will show: the orange strip with the struck price, the offer price, the saving and the countdown, and the price card. *অফার চালু করুন* / *হালনাগাদ করুন* sends `PUT /super/offer`; *এখনই অফার শেষ করুন* asks once more, then `DELETE /super/offer`. On the public site the strip sits above the header of every page and the price card shows the struck regular price and the clock; both appear only while `GET /public/offer` returns an offer and disappear by themselves when the end time passes. The countdown is announced to a screen reader as one sentence with the end time, not every second; with reduced motion it ticks once a minute and hides the seconds. Errors: `VALIDATION_ERROR` (offer not lower, end in the past or beyond 90 days), `UNAUTHENTICATED`/`FORBIDDEN` for a non-superadmin.
- **S6** payments (D67): nav entry *পেমেন্ট* with the number of pending ones. Filter chips অপেক্ষায় (default) / নিশ্চিত / বাতিল / সব. Each row (card on a phone): restaurant (link), method, **TrxID with a copy button**, sender number, expected amount, submitted time. **Confirm** opens a dialog that restates the amount and the new `paidUntil`, with a reminder to match the TrxID and amount in the bKash/Nagad app first; **Reject** asks for a reason (1–200). States: loading skeleton · empty ("কোনো পেমেন্ট অপেক্ষায় নেই") · offline · `PAYMENT_STATE_INVALID` reloads the list.
- **S7** idle restaurants (D86): nav entry *অচল*. Window chips 30 / 60 (default) / 90 / 180 days; a restaurant is listed when it is on the free plan, never had a paid period, has no confirmed fee payment, is not in an outlet group and its newest order, newest staff sign-in and creation day are all older than the window; longest idle first, at most 200. Each row: name, code, idle days, last use, orders ever, created, and a *দেখুন* button to the restaurant's page, where the delete of D82 lives. Nothing is deleted from the list. API: `GET /super/restaurants/idle?days=`.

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
