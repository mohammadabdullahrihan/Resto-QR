# 05 — Data Schema (MongoDB / Mongoose 9)

> Status: **LOCKED for MVP**. Decision: the database stays **MongoDB** (owner decision, 2026-12-19). This document gives a *relational-style* specification — tables, columns, types, keys, indexes — and replaces SQL Row-Level Security with the **tenant data-layer guard** described in §3, which is functionally equivalent and already built and tested.
> Legend: `✔B` already implemented in code · `PLAN` to be implemented in the phase noted in `06_Plan.md` · `RESERVED` specified but **not** built in MVP (see `01_PRD §7`).
> Types: `ObjectId`, `String`, `Number` (JS double; **money = integer paisa**), `Boolean`, `Date` (UTC), `Mixed`. `PK` = `_id` (ObjectId). `FK` = reference by ObjectId (no DB-enforced FK in MongoDB → enforced in services and tested).

---

## 1. Entity overview

```mermaid
erDiagram
  restaurants ||--o{ users : has
  restaurants ||--o{ tables : has
  restaurants ||--o{ categories : has
  categories  ||--o{ menuItems : contains
  tables      ||--o{ tableSessions : hosts
  tableSessions ||--o{ orders : groups
  tables      ||--o{ orders : "ordered at"
  orders      ||--o{ payments : "settled by (orderIds[])"
  payments    ||--o{ refunds : "refunded by"
  orders      ||--o{ refunds : "refund targets"
  tables      ||--o{ calls : raises
  users       ||--o{ refreshTokens : owns
  restaurants ||--o{ auditLogs : records
  restaurants ||--o{ counters : numbers
  restaurants ||--o{ subscriptionPayments : "pays the monthly fee by TrxID (D67)"
  restaurants ||--o{ plans : "subscribes (RESERVED)"
  restaurants ||--o{ invoices : "billed (RESERVED)"
```

| Collection | Tenant-scoped (`restaurantId`) | Status |
|---|---|---|
| restaurants | no (**is** the tenant) | ✔B (fields to extend: PLAN P1) |
| users | yes (`null` for superadmin) | ✔B (+PLAN fields) |
| refreshTokens | no (keyed by user) | ✔B |
| auditLogs | yes (`null` for platform events) | ✔B |
| tables | yes | PLAN P2 |
| categories | yes | PLAN P2 |
| menuItems | yes | PLAN P2 |
| tableSessions | yes | PLAN P2 |
| orders | yes | PLAN P2 |
| counters | yes | PLAN P2 |
| calls | yes | PLAN P2 |
| feedback | yes | ✔B (D94) |
| pushSubscriptions | yes (the `endpoint` index is platform-wide) | ✔B (D96) |
| payments | yes | PLAN P2 |
| refunds | yes | PLAN P2 |
| approvalAttempts | yes | ✔B |
| subscriptionPayments | yes (the TrxID index is platform-wide, §2.13e) | ✔B (D67) |
| plans, invoices | plans: no · invoices: yes | RESERVED |

**Response mappers (✔B `src/models/dto.js`):** `toPublicUser`, `toPublicRestaurant` (customer-safe), `toTenantRestaurant` (staff view). They are **allowlists**; API responses never serialize a Mongoose document directly.

**Global conventions:** all collections `timestamps: true` (`createdAt`, `updatedAt`) unless stated; `strict` schemas; `select:false` on secrets; **every tenant-scoped collection's compound indexes start with `restaurantId`**; enums are exported constants from the model file and reused by Zod schemas (single source).

---

## 2. Collections

### 2.1 `restaurants` ✔B
| Column | Type | Constraints / default | Notes |
|---|---|---|---|
| `_id` | ObjectId | PK | |
| `name` | String | required, trim | display name (Bangla ok) |
| `slug` | String | required, **unique**, lowercase, `/^[a-z0-9-]+$/`, 3–60, `immutable` ✔B | used in QR URL & PIN login code; immutable after creation |
| `logo` | `{publicId:String, url:String, width:Number, height:Number}` | optional | ✔B Cloudinary; folder `restoqr/{id}/logo` |
| `phone`, `address` | String | optional | |
| `vatPercent` | Number | 0–100, default 0 | decimals allowed (e.g. 7.5) |
| `serviceChargePercent` | Number | 0–100, default 0 | |
| `settings.requireWaiterConfirm` | Boolean | default `true` | `false` ⇒ QR orders auto-confirm (still allowed, but flagged as off-brand) |
| `settings.ordersEnabled` | Boolean | default `true` | master switch for customer ordering |
| `plan` | String enum `free\|qr_basic\|qr_kitchen` | default `free` | **Only one rule reads it (D85):** a `free` restaurant takes at most 300 orders per Dhaka calendar month (`utils/planLimits.js`; rejected and cancelled orders do not count); `qr_basic` and `qr_kitchen` have no limit. Nothing else differs between plans |
| `subscriptionStatus` | enum `active\|past_due\|suspended` | default `active` | `suspended` blocks staff login + public ordering |
| `paidUntil` | Date \| null | default `null` ✔B (D67) | the end of the month the restaurant has paid for; set only by the super admin confirming a subscription payment (`max(now, paidUntil) + 30 days`). **Informational:** nothing locks when it passes. `null` = never paid. Exposed by `toTenantRestaurant` / `toSuperRestaurant`, not to the floor view |
| `timezone` | String | fixed `'Asia/Dhaka'`, `immutable` | ✔B (constant, not editable) |
| `groupId` | ObjectId \| null | default `null`, index `{groupId:1}` | D71. Outlets of one owner share a `groupId` (the first outlet's `_id`); `null` = a stand-alone restaurant. Set only by the super admin ("add outlet"). It is NOT a tenant key: every tenant model is still scoped by `restaurantId` alone. |
| `createdVia` | enum `admin\|self` | default `admin`, `immutable` | `self` = the owner opened it with Google sign-in (D54); `admin` = created by the super admin |
| `createdAt`, `updatedAt` | Date | | |

**Indexes:** `{slug:1}` unique ✔B.

### 2.2 `users` ✔B
| Column | Type | Constraints / default | Notes |
|---|---|---|---|
| `_id` | ObjectId | PK | |
| `restaurantId` | ObjectId → restaurants | `null` only when `role=superadmin` | tenant plugin stamps/filters |
| `name` | String | required | |
| `email` | String | lowercase, trim; unique (sparse) | required for roles `owner, manager, cashier, superadmin`; absent for PIN-only staff |
| `passwordHash` | String | `select:false` | bcrypt; required when `email` set |
| `pinHash` | String | `select:false` | waiter/kitchen: **login PIN**; manager/owner: **refund-approval PIN** (cannot log in with it, Δ5) |
| `role` | enum `superadmin\|owner\|manager\|cashier\|waiter\|kitchen` | required | |
| `groupId` | ObjectId \| null | default `null`, partial index `{groupId:1}` | D71. Only a **group owner** (`role=owner`) has it. The owner may switch to any ACTIVE restaurant with the same `groupId`; the switch rewrites this user's `restaurantId` (so the signed token, the refresh path and `checkAccount` all agree). Never returned by the API as such (the API says `isGroupOwner`). |
| `isActive` | Boolean | default `true` | inactive ⇒ cannot sign in, refresh fails |
| `failedLoginAttempts` | Number | default 0 | email login |
| `lockedUntil` | Date \| null | | 5-min lock after 5 failures |
| `lastLoginAt` | Date | | |
| `mustChangePassword` | Boolean | default `false` | ✔B field (enforcement flow = P1-18) — set for onboarding/temp passwords |
| `totpSecret` | String (sealed) | `select:false`, superadmin only. AES-256-GCM `v1.<iv>.<tag>.<data>`, key `TOTP_ENCRYPTION_KEY` | ✔B (P1-22) |
| `totpEnabled` | Boolean | default `false`; set by the first valid code | ✔B |
| `totpLastStep` | Number | default -1, `select:false`; last accepted 30 s step, so a code is never accepted twice | ✔B |
| `recoveryCodes` | [{hash, usedAt}] | `select:false`; 10 codes, SHA-256 of 64 random bits, each usable once | ✔B |
| `googleSub` | String | unique (sparse); the Firebase user id of the linked Google account; never returned by the API | D54. Set at self-registration or at the first Google sign-in of an existing account with the same verified email. Never for `superadmin`. |
| `avatarUrl` | String | `https://…googleusercontent.com/…` only, ≤ 500 chars | D54. The Google profile photo, refreshed at each Google sign-in; returned as `avatarUrl` (or `null`). |

**Indexes:** `{email:1}` unique+sparse ✔B · `{googleSub:1}` unique+sparse (D54) · `{restaurantId:1, role:1}` ✔B · PLAN `{restaurantId:1, isActive:1}`.
**Invariants:** PIN unique **within** a restaurant among active PIN users (service-level compare; not indexable because of salting) · an owner must always exist per restaurant (cannot deactivate/demote the last owner).

### 2.3 `refreshTokens` ✔B
| Column | Type | Constraints |
|---|---|---|
| `jti` | String | required, **unique** |
| `familyId` | String | required, indexed |
| `userId` | ObjectId → users | required, indexed |
| `expiresAt` | Date | required, **TTL index** `expireAfterSeconds:0` |
| `usedAt` | Date \| null | set on rotation |
| `revokedAt` | Date \| null | set on logout / family revoke |
| `createdAt` | Date | |

Not tenant-scoped (accessed only inside `runUnscoped` auth code).

### 2.4 `auditLogs` ✔B (append-only)
| Column | Type | Notes |
|---|---|---|
| `restaurantId` | ObjectId \| null | `null` = platform event (e.g. superadmin created a restaurant) |
| `actorId` | ObjectId → users | |
| `action` | String | catalogue below |
| `entity` | String | collection name |
| `entityId` | ObjectId | |
| `before`, `after` | Mixed | **never contain hashes/secrets** |
| `ip` | String | |
| `createdAt` | Date | no `updatedAt` |

**Indexes:** `{restaurantId:1, createdAt:-1}` ✔B · PLAN `{restaurantId:1, action:1, createdAt:-1}`.
**Immutability:** Mongoose hooks throw on any update/delete/replace; `save` throws unless `isNew` ✔B. (Production DB user for the app should additionally lack `update/remove` on this collection — ops task at launch.)
**Action catalogue (closed set):** `restaurant.create|suspend|unsuspend|update|delete` · `user.create|update|deactivate|pin_reset` · `menu.item.create|update|delete|price_change` · `menu.category.create|update|delete` · `table.create|update|qr_rotate` · `order.edit|reject|cancel` · `payment.create` · `refund.request|approve|deny` · `settings.update` · `auth.pin_locked` · `auth.password_change` · `restaurant.self_register` · `auth.google_link` · `offer.set|end` · `subscription.payment.submit|confirm|reject` (D67; `restaurantId` is the paying restaurant's, the actor is the owner who submitted or the super admin who decided) · `auth.outlet_switch` (D71; written in the TARGET outlet's trail, before/after = outlet ids and names) · `menu.copy` (D71; counts and the source outlet's name) · `restaurant.outlet_create` (D71; platform row, `restaurantId` null).

### 2.5 `tables` ✔B (P2-04)
| Column | Type | Constraints |
|---|---|---|
| `restaurantId` | ObjectId | required |
| `label` | String | required, 1–20 (e.g. "৫", "A3") |
| `section` | String | optional (e.g. "ছাদ") |
| `kind` | String | D98: `dine` (default; rows written before it read as `dine`) or `takeaway`: the restaurant's takeaway link. At most one `takeaway` per restaurant (partial unique index on `{restaurantId}` where `kind:'takeaway'`); its `label` is always `টেকঅ্যাওয়ে`, its capacity 1, and it is never given a party (`guestEpoch` stays 0) |
| `capacity` | Number | int 1–50, default 4 |
| `qrToken` | String | required, **globally unique**, 22 chars base64url from 16 random bytes |
| `qrRotatedAt` | Date | |
| `guestEpoch` | Number (ms) | default 0; server-only, never in a DTO. Set to `Date.now()` when a `tableSession` of this table is closed (inside the payment transaction, and by the idle sweep). A customer table token carries the value it was issued under (`ge`); an older one is read-only (see §4) |
| `isActive` | Boolean | default `true` |
| `lastCallAt` | `{waiter: Date, bill: Date}` | server-only, never in a DTO. Set when a customer calls: the 60 s cooldown is claimed atomically here, so simultaneous taps make one call |

**Indexes:** `{qrToken:1}` unique · `{restaurantId:1, label:1}` unique · `{restaurantId:1, isActive:1}`.
**API rules:** owner/manager manage; every staff role reads, but only owner/manager receive `qrToken`/`qrRotatedAt`. `DELETE` removes a table with no history; once sessions exist it returns `200 {deactivated:true}` instead. Rotating the QR kills the old token immediately and every customer session issued before it.
**Public lookup:** `GET /public/r/:slug/t/:qrToken` resolves `qrToken` inside `runUnscoped`, then verifies `table.restaurantId === restaurant._id` (slug must match) before entering the tenant context.

### 2.6 `categories` ✔B (P2-01)
`restaurantId`, `nameBn` (String, required, ≤60), `nameEn` (String, ≤60), `sortOrder` (Number int, default 0), `isActive` (Boolean, default true).
**Indexes:** `{restaurantId:1, sortOrder:1}` · `{restaurantId:1, nameBn:1}` unique.

### 2.7 `menuItems` ✔B (P2-03)
| Column | Type | Constraints |
|---|---|---|
| `restaurantId` | ObjectId | required |
| `categoryId` | ObjectId → categories | required (verified same tenant) |
| `nameBn` | String | required, ≤80 |
| `nameEn` | String | ≤80 |
| `descriptionBn` | String | ≤500 |
| `price` | Number | **int paisa**, `1 ≤ price ≤ 10_000_000` |
| `image` | `{publicId, url, width, height, version}` | optional; `publicId` must start `restoqr/{restaurantId}/menu/` |
| `variants` | `[{ _id, name:String≤40, priceDelta:int paisa (may be negative, resulting price ≥ 1) }]` | ≤ 10 |
| `isAvailable` | Boolean | default true — "sold out" toggle |
| `isActive` | Boolean | default true — soft delete (kept when referenced by orders) |
| `prepTimeMin` | Number | int 0–180 |
| `tags` | `[String]` | ≤ 8, each ≤ 20 (e.g. "ঝাল", "নিরামিষ") |
| `stockQty` | Number | int 0–9999 or `null` (default; not counted) (D95). Down by the line quantities when an order is **confirmed** (3 conditional updates: enough → `$inc`; less than asked → clamp to 0; at 0 and available → `isAvailable:false`). Up again when a manager cancels a confirmed order. Set to 0 by the owner → sold out; raised above 0 on a dish that was at 0 → back on sale unless the same request says `isAvailable:false`. **Staff DTO only**; the guest menu never carries it. Not copied by *copy menu* between outlets |
| `allergens` | `[String]` | default `[]`; each one of `ALLERGENS` (`milk, egg, nuts, peanuts, gluten, soy, fish, shellfish, sesame`), no repeats (D93). Shown to guests on the item sheet |
| `sortOrder` | Number | int |
| `addons` | — | **RESERVED** (not in MVP) |

**Indexes:** `{restaurantId:1, categoryId:1, sortOrder:1}` · `{restaurantId:1, isActive:1, isAvailable:1}`.
**Audit:** any change to `price` or a variant `priceDelta` ⇒ `menu.item.price_change` with before/after (price + `[{name, priceDelta}]`). Other field changes ⇒ `menu.item.update`; availability toggles ⇒ `menu.item.update` (the kitchen may flip `isAvailable` through `PATCH /menu/items/:id/availability`, nothing else on the item; decision D25).
**API rules:** `sortOrder` is server-assigned (appended to the category); variant names are unique per item; `price + priceDelta` must stay in 1…10,000,000; `DELETE` hard-deletes unless an order references the item, then it returns `200 {hidden:true}` and sets `isActive=false` (image kept). Replacing/removing an image destroys the old Cloudinary asset (best effort).

### 2.8 `tableSessions` ✔B (P2-06)
| Column | Type | Constraints |
|---|---|---|
| `restaurantId`, `tableId` | ObjectId | required |
| `status` | enum `open\|billing\|closed` | default `open` |
| `isOpen` | Boolean | `true` while status ≠ `closed` (supports partial unique index) |
| `openedAt` / `closedAt` | Date | |
| `orderIds` | `[ObjectId]` | denormalised list (≤ 200) |
| `partyKey` | String | D98: `main` for a dining table (rows written before it have none and count as `main`), `tk:<clientOrderId>` for a takeaway order, which gets a session of its own. The one-open-session unique index is `{restaurantId, tableId, partyKey}` where `isOpen` (a deploy must run `npm run db:indexes`; outside production the old index is dropped on connect) |

**Indexes:** `{restaurantId:1, tableId:1, closedAt:1}` · **partial unique** `{restaurantId:1, tableId:1}` where `isOpen:true` (one open session per table) · `{restaurantId:1, isOpen:1, openedAt:1}`.

### 2.9 `orders` ✔B model (P2-07); creation service = P2-08
| Column | Type | Constraints / notes |
|---|---|---|
| `restaurantId`, `tableId`, `sessionId` | ObjectId | required |
| `orderNo` | Number | int, from `counters`, unique per (restaurant, `orderDate`) |
| `orderDate` | String `YYYY-MM-DD` | Dhaka calendar day of `placedAt` |
| `source` | enum `qr\|waiter\|marketplace` | `marketplace` RESERVED |
| `status` | enum `placed\|confirmed\|preparing\|ready\|served\|paid\|rejected\|cancelled` | see `02_AppFlow §3.1` |
| `items` | subdocs (below) | 1–30 |
| `subtotal`, `vat`, `serviceCharge`, `discount`, `total` | Number int paisa | `discount` always 0 in MVP (NG-11); `total = subtotal+vat+serviceCharge−discount` |
| `vatPercentSnapshot`, `serviceChargePercentSnapshot` | Number | rates at placement time |
| `clientOrderId` | String (UUID v4) | required for `qr`/`waiter`; **unique per restaurant** |
| `guestParty` | String ≤ 40 | D98, takeaway guests only: the visitor id from the guest's token. Immutable, server-only, never in a DTO; a guest reads, cancels and rates only orders carrying his own |
| `tableNote` | String ≤200 | optional |
| `placedAt` | Date | server time |
| `confirmedAt`, `confirmedBy` | Date, ObjectId→users | |
| `etaMin` | Number | int 1–180 or `null`; server-derived: the longest `prepTimeMin` among the lines when the order is placed or edited (D93). Never sent by the client |
| `rejectedAt`, `rejectedBy`, `rejectionReasonCode`, `rejectionNote` | | code ∈ `out_of_stock\|wrong_table\|duplicate\|kitchen_closed\|other` |
| `cancelledAt`, `cancelledBy`, `cancelReasonCode` | | `cancelledBy` may be `null` for customer; code ∈ `customer_request\|kitchen_issue\|out_of_stock\|duplicate\|other` (required when a manager/owner cancels a confirmed/preparing order; optional for `placed` cancellations) |
| `preparingAt`, `readyAt`, `servedAt`, `paidAt` | Date | Staff DTO also returns `paymentId` (string or null) so a refund can be raised from any device. |
| `paymentId` | ObjectId→payments | set when paid |

**`items[]` subdocument:** `_id`, `menuItemId` (ObjectId), `nameSnapshot` (String), `variantSnapshot` (`{variantId?, name, priceDelta}` | null; `variantId` is the menu variant's `_id` at order time, absent on orders placed before 2026-12-20; the staff DTO exposes it as `variant.id`; the customer view keeps names only), `unitPrice` (int paisa = price + priceDelta at order time), `qty` (int 1–20), `note` (≤120), `lineTotal` (int = unitPrice×qty), `status` (`pending|preparing|ready`, KDS per-item).
**Indexes:**
- `{restaurantId:1, status:1, placedAt:1}` — waiter inbox, KDS
- `{restaurantId:1, clientOrderId:1}` **unique** — idempotency
- `{restaurantId:1, orderDate:1, orderNo:1}` **unique**
- `{restaurantId:1, tableId:1, status:1}` — table views
- `{restaurantId:1, sessionId:1}` — billing
- `{restaurantId:1, placedAt:-1}` — reports, `?since=`
**Invariants:** after `confirmed`, `items`/totals are immutable (only status fields change) · `nameSnapshot/unitPrice` never recomputed from the live menu.

### 2.10 `counters` ✔B (P2-06)
`restaurantId`, `key` (String, e.g. `order:2026-12-19`), `seq` (Number). **Unique** `{restaurantId:1, key:1}`. Increment with `findOneAndUpdate({key},{$inc:{seq:1}},{upsert:true,new:true})` inside the order-creation transaction. Every order of a restaurant touches this one document, so MongoDB aborts a concurrent transaction on it (write conflict) and the driver retries at once: with 30 tables ordering together that was a retry storm (measured: 1377 aborted attempts for 300 orders, p95 3.8 s). `createOrder` therefore queues the transactions of one restaurant inside the process (`src/utils/keyedQueue.js`); conflicts with other API processes are still absorbed by the transaction retry. Numbers stay consecutive (the increment rolls back with the order). Measured in `docs/ops/performance.md`.

### 2.11 `calls` ✔B (P2-12)
`restaurantId`, `tableId`, `type` (`waiter|bill`), `status` (`open|handled`), `handledBy` (ObjectId), `handledAt` (Date), `createdAt`.
**Indexes:** `{restaurantId:1, status:1, createdAt:-1}` · **TTL** on `createdAt` 30 days · the 60 s cooldown is claimed atomically on the table (`tables.lastCallAt.waiter|bill`, server-only), not by looking at earlier calls.

### 2.11a `feedback` ✔B (D94)
A guest's rating of one order. `restaurantId`, `orderId`, `tableId`, `orderNo` (copy), `tableLabel` (copy, ≤ 40), `rating` (int 1–5), `comment` (≤ 300, trimmed, optional), `createdAt`. **No name, phone, address or IP exists on it.**
**Indexes:** `{restaurantId:1, orderId:1}` **unique** (one rating per order; a retry is the same row) · `{restaurantId:1, createdAt:-1}`. Written only by `POST /public/orders/:id/feedback` (table token, order `served` or `paid`, inside the guest's own party window); read by `GET /feedback` and `/feedback/summary` (owner, manager). Never sent to any third party.

### 2.11b `pushSubscriptions` ✔B (D96)
One staff phone that agreed to alerts. `restaurantId`, `userId`, `role` (a copy, to pick who gets an alert), `endpoint` (≤ 600, https, one of the browsers' push services), `keys.p256dh`, `keys.auth`, `createdAt`. **`endpoint` and `keys` are the device's secrets: used to send, never in any response, log or audit row.**
**Indexes:** `{endpoint:1}` **unique platform-wide** (a phone is one row; signing in at another restaurant moves it) · `{restaurantId:1, role:1}` · **TTL** on `createdAt` 180 days. A push service answering 404/410 deletes the row.

### 2.12 `payments` ✔B (P2-14 model, P2-15 write path)
| Column | Type | Constraints |
|---|---|---|
| `restaurantId`, `sessionId` | ObjectId | required |
| `orderIds` | `[ObjectId]` | ≥ 1, all in `sessionId`, none already paid |
| `method` | enum `cash\|bkash\|nagad\|card` | |
| `amount` | Number int paisa | must equal Σ order totals of `orderIds` (server-verified) |
| `tendered`, `change` | Number int | cash only; with a tip `change = tendered − amount − tip` |
| `tip` | Number int ≥ 0 | D97: the cashier's tip entry, default 0, absent in older rows (read as 0), `tip ≤ amount` when created; never part of `amount`, so VAT, gross, refunds and net do not move; refunds do not return it |
| `trxId` | String | required for `bkash\|nagad`; 8–12 `[A-Z0-9]`; absent for cash |
| `idempotencyKey` | String (UUID) | required |
| `refundedAmount` | Number int | default 0, ≤ `amount` |
| `receivedBy` | ObjectId→users | server-derived |
| `paidAt` | Date | |

**Indexes:** `{restaurantId:1, sessionId:1}` · `{restaurantId:1, trxId:1}` **unique, partial** (`trxId` is a string) · `{restaurantId:1, idempotencyKey:1}` **unique** · `{restaurantId:1, paidAt:-1}`.
**Model guards (P2-14):** method rules are validated in the model (cash needs `tendered ≥ amount + tip` and `change = tendered − amount − tip`; bKash/Nagad need `trxId`, stored uppercase; cash/card carry none); only `refundedAmount` may ever change (`updatedAt` aside); nothing can be deleted.
**Write path (one transaction):** verify orders `served`, unpaid → insert payment → set orders `paid`+`paymentId`+`paidAt` → if all session orders terminal, close session → audit `payment.create`.

### 2.13 `refunds` ✔B (P2-16) — append-only (hooks as `auditLogs`, except the single `requested→approved|denied` transition performed via one conditional update)
| Column | Type | Constraints |
|---|---|---|
| `restaurantId`, `paymentId`, `orderId` | ObjectId | required |
| `amount` | Number int paisa | `1 ≤ amount ≤ payment.amount − payment.refundedAmount` |
| `reasonCode` | enum `wrong_item\|quality_issue\|long_wait\|duplicate_charge\|customer_cancelled\|other` | required |
| `note` | String ≤300 | required when `other` |
| `status` | enum `requested\|approved\|denied` | |
| `requestedBy`, `requestedAt` | ObjectId, Date | server-derived from the session user |
| `decidedBy`, `decidedAt`, `decisionNote` | ObjectId, Date, String | `decidedBy` = the **approver** (manager/owner), not necessarily the logged-in session user |
| `decidedVia` | ObjectId→users | the session user whose device submitted the decision (e.g. the cashier) |

**Indexes:** `{restaurantId:1, status:1, createdAt:-1}` · `{restaurantId:1, paymentId:1}`.
**Approval ("manager PIN at the counter"):** `PATCH /refunds/:id/approve {approverId, pin}`, callable by an authenticated `cashier|manager|owner` session. The server loads `approverId` (same tenant, active, role `manager|owner`), requires `approverId ≠ requestedBy`, applies the 3-strike lock of the **(approver, requester) pair** (`approvalAttempts`, §2.13a; requester = the session user), bcrypt-compares `pin` with the approver's `pinHash`, then in one transaction: conditional update `status requested→approved` (+`decidedBy`, `decidedVia`, `decidedAt`), `payment.refundedAmount += amount` (guarded `≤ amount`), audit `refund.approve` recording **both** `decidedBy` and `decidedVia`. `deny` uses the same approver-PIN check.

### 2.13a `approvalAttempts` ✔B — wrong-PIN strikes of the refund-approval PIN
Replaces the former `users.approvalFailedAttempts/approvalLockedUntil`: counting on the approver let anyone who typed 3 wrong PINs lock a manager out of every device.
| Column | Type | Notes |
|---|---|---|
| `restaurantId` | ObjectId | required (tenant plugin) |
| `approverId`, `requesterId` | ObjectId → users | required; requester = the logged-in user making the request (the cashier) |
| `failedAttempts` | Number | default 0; attempts reserved in the current streak, **before** the PIN is compared (atomic `findOneAndUpdate` filtered on `lockedUntil: null` and `failedAttempts < 3`, so a burst of parallel guesses makes at most 3 comparisons and the counter never passes 3). Reset by a correct PIN and when a lock has expired |
| `lockedUntil` | Date \| null | set by the 3rd wrong PIN (+5 min) → `429 PIN_LOCKED` for this pair only |
| `lastAttemptAt` | Date \| null | window of the per-approver brake |
**Indexes:** `{restaurantId:1, approverId:1, requesterId:1}` unique · `{restaurantId:1, approverId:1, lastAttemptAt:1}`. No TTL and no `timestamps` (bounded by approvers × staff).
**Global brake:** before reserving, the sum of `failedAttempts` over the approver's rows with `lastAttemptAt` in the last 15 min; ≥ 12 → `429 PIN_LOCKED` for every requester. A single requester can contribute at most 3, so it takes 4+ accounts. Cleared by the owner resetting that approver's PIN (`users.service resetPin` deletes the approver's rows) or by the window passing. Parallel bursts from many accounts can overshoot the check slightly; each pair is still capped at 3 comparisons.

### 2.13b `jobRuns` ✔B (P2-19) — not tenant data
| Column | Type | Notes |
|---|---|---|
| `name` | String | **unique**; `close-idle-sessions` (every 15 min), `clean-orphan-images` (weekly), `purge-handled-inquiries` (daily, D43) |
| `nextRunAt` | Date | the next run may start at or after this; claimed atomically (`findOneAndUpdate` filtered on `nextRunAt ≤ now`), so exactly one server instance runs each job per interval |
| `lastRunAt`, `lastFinishedAt`, `lastResult` | Date, Date, Mixed | what the last run reported |
**Jobs:** *close-idle-sessions* closes `open|billing` sessions opened > 12 h ago with no order in `placed…served` (a new order attaching meanwhile cancels the close). *clean-orphan-images* deletes Cloudinary assets under `restoqr/` that are older than 24 h and referenced by no menu item or restaurant logo (skipped when Cloudinary is not configured).

### 2.13c `inquiries` ✔B (D43) — platform data, not tenant data (no `restaurantId`; only the super admin reads it)
- **D79:** a `source` column (`contact` default | `chat`); the chat start writes `message: 'Chat started'` (12 characters, so the 10–1000 rule holds). The chat token is a signed value (HMAC with a server secret derived from the existing JWT secret, claim `inquiryId`, 2 h), not stored.
| Column | Type | Notes |
|---|---|---|
| `name` | String | required, trimmed, 2–80 |
| `phone` | String | required; stored as digits only (leading `+` kept off), 8–15 |
| `email` | String? | optional, lower-cased, ≤ 120 |
| `restaurantName` | String? | optional, ≤ 80 |
| `message` | String | required, 10–1000, plain text |
| `lang` | `bn`\|`en` | the visitor's language (default `bn`) |
| `source` | `contact`\|`chat` | default `contact` (D79; defined in the model, not in `enums.js`; rows from before D79 read as `contact`) |
| `status` | `new`\|`read`\|`handled` | default `new` (`INQUIRY_STATUS` in `enums.js`, mirrored in the frontend) |
| `readAt`, `handledAt` | Date? | set by the status change |
| `createdAt`, `updatedAt` | Date | |
**Indexes:** `{status: 1, createdAt: -1}`, `{createdAt: -1}`. **Privacy:** it holds the personal data a visitor typed (name, phone, maybe email). It is never returned by any public route, never logged (the request body is not logged), and the DTO `toInquiry` is an allowlist. No client IP is stored. **Retention (owner decision, D43):** the job `purge-handled-inquiries` (daily) deletes messages whose `handledAt` is older than 12 months; new and read ones are never deleted. The Contact page says so.

### 2.13d `siteOffers` ✔B (D63) — platform data, not tenant data (no `restaurantId`; one document, `key: 'main'`)
| Column | Type | Notes |
|---|---|---|
| `key` | String | `'main'`, unique, immutable: there is only ever one site offer |
| `active` | Boolean | switched on by `PUT /super/offer`, off by `DELETE /super/offer` |
| `regularPaisa` | Int | the real price that returns after the offer, integer paisa, 100..10,000,000 |
| `offerPaisa` | Int | strictly lower than `regularPaisa` |
| `endsAt` | Date | at least 1 minute and at most 90 days after the moment it is set |
| `labelBn`, `labelEn` | String? | optional name shown on the strip (≤ 60); empty means the default words |
| `startedAt`, `endedAt` | Date? | `startedAt` is kept while the offer keeps running; `endedAt` is set by *end now* |
| `createdAt`, `updatedAt` | Date | |
**Index:** unique `{key: 1}`. **Running** means `active && endsAt > now`; an expired offer is simply not shown, nothing has to switch it off. **Public shape:** `toPublicOffer` (prices, saving, percent, end time, names; no ids, no audit data). **Audit:** `offer.set` / `offer.end` with before and after, `restaurantId: null`.

### 2.13e `subscriptionPayments` ✔B (D67) — a restaurant's monthly fee, paid by hand and recorded by TrxID
A tenant collection (`restaurantId` is stamped and filtered by the tenant plugin). The owner submits it; the super admin reads and decides it unscoped (`runUnscoped`). The app cannot check a TrxID against bKash/Nagad and holds no money: the super admin matches it in the bKash/Nagad app by eye.
| Column | Type | Constraints / default | Notes |
|---|---|---|---|
| `restaurantId` | ObjectId → restaurants | required | from the token, never the body |
| `method` | enum `bkash\|nagad` | required | `SUBSCRIPTION_PAYMENT_METHODS` |
| `trxId` | String | required, uppercase, `/^[A-Z0-9]{8,12}$/` | same shape as the cashier's mobile payments; stored upper-case so case never defeats the unique index |
| `senderNumber` | String | required, `/^01[3-9][0-9]{8}$/` | the number the money came from; `+8801…`, `8801…` and `01…` are all stored as `01XXXXXXXXX` |
| `expectedPaisa` | Int | required, ≥ 1 | the fee at submit time (running site offer's `offerPaisa`, else `SUBSCRIPTION_FEE_PAISA`) × the number of locations covered (D76); when the payment covers every non-suspended location of a group of four or more it is the package price `groupMonthlyPaisa(fee, count)` instead (`utils/pricing.js`); **never taken from the client** |
| `status` | enum `pending\|confirmed\|rejected` | default `pending` | `SUBSCRIPTION_PAYMENT_STATUSES` |
| `submittedBy` | ObjectId → users | required | the owner, from the token |
| `reviewedBy`, `reviewedAt` | ObjectId → users, Date | set on confirm/reject | the super admin |
| `coversRestaurantIds` | ObjectId[] → restaurants | optional; absent or empty means just `restaurantId` | D76: the locations of the owner's group this one payment renews; `expectedPaisa` is the fee × their count (or the package price, see above); every id is in the same `groupId` as the payer |
| `rejectReason` | String | ≤ 200, set on reject | shown to the owner |
| `periods` | `[{restaurantId, periodStart, periodEnd}]` | set on confirm (D76) | one entry per covered location |
| `periodStart`, `periodEnd` | Date | set on confirm | the 30 days this payment bought: `periodStart = max(now, restaurant.paidUntil)`, `periodEnd = periodStart + 30 days` (= the new `restaurants.paidUntil`) |
| `createdAt`, `updatedAt` | Date | | |
**Indexes:** `{trxId: 1}` **unique, platform-wide** (a bKash TrxID cannot belong to two restaurants; partial on `trxId` being a string so a row without one never collides on null) · `{restaurantId: 1, createdAt: -1}` (the owner's history) · `{status: 1, createdAt: 1}` (the super admin's queue, oldest first) · `{restaurantId: 1, status: 1}` **unique, partial on `status: 'pending'`** (at most one pending submission per restaurant, enforced by the database so two quick taps cannot create two). This is a deliberate exception to "every tenant index starts with `restaurantId`": the tenant plugin only filters queries and stamps writes, it never touches indexes, so a platform-wide unique key works; a duplicate on it surfaces as `409 DUPLICATE {field: 'trxId'}` (a restaurant can learn only that *some* payment already used that TrxID, nothing about whose). A rejected TrxID stays used.
**Invariants:** (1) the status moves only `pending → confirmed | rejected`, by a **conditional update** (`{_id, status: 'pending'}`), so of two simultaneous decisions exactly one wins and the other gets `PAYMENT_STATE_INVALID`; (2) confirming runs in one transaction: payment `confirmed`, `restaurants.paidUntil = max(now, paidUntil) + 30 days`, `subscriptionStatus` `past_due → active` (`suspended` stays suspended: a manual decision, and `active` is untouched), audit row; (3) submit, confirm and reject are each audited (`subscription.payment.submit|confirm|reject`, `restaurantId` = the paying restaurant, `before`/`after` carry `paidUntil` and status on confirm; no secrets); (4) the amount is server-derived on submit and never changes afterwards; (5) nothing is locked or downgraded automatically when `paidUntil` passes. **Shapes:** `toTenantSubscriptionPayment` (owner: no reviewer id, no restaurant block) and `toSuperSubscriptionPayment` (adds `restaurantId`, `restaurant {id, name, slug}`, `reviewedBy`); both are allowlists (D76: both add `covers`, the covered locations as `{id, name}`, super admin with `slug`; a payment without `coversRestaurantIds` lists just its payer; `periods` and `coversRestaurantIds` themselves are not sent).

### 2.14 `plans`, `invoices` RESERVED
Specified in the plan (limits, billing periods, payment status) — **not built in MVP** (NG-03). Do not create models, routes or UI.

---

## 3. Multi-tenancy & isolation (the "RLS" of this system)

PostgreSQL RLS is replaced by a **fail-closed data-layer guard** (`plugins/tenant.js`, registered via `config/mongoose.js`):

| SQL RLS concept | RestoQR equivalent | Where |
|---|---|---|
| `ENABLE ROW LEVEL SECURITY` | Plugin applies to every schema declaring a `restaurantId` path | `mongoose.plugin(tenantPlugin)` before any model compiles |
| `USING (restaurant_id = current_setting('app.restaurant_id'))` | `this.where({restaurantId})` injected into `find, findOne, findOneAnd*, update*, replaceOne, delete*, countDocuments, distinct`; `$match` unshifted into `aggregate` | `plugins/tenant.js` |
| `WITH CHECK (…)` | `pre('save')`/`insertMany` stamp `restaurantId` and **throw** on mismatch | same |
| `SET LOCAL app.restaurant_id` per request | `AsyncLocalStorage` set by `authenticate` (staff JWT) / `tableAuth` (table JWT) | `utils/tenantContext.js` |
| default deny | no context ⇒ `TenantContextError` | |
| `BYPASSRLS` role | `runUnscoped()` (superadmin, auth, jobs, seed) | audited usage list in `04_TRD §5.1` |

**Rules**
1. A request's tenant comes **only** from a verified token (`restaurantId` claim). Bodies/params/queries cannot override (Zod strips `restaurantId`).
2. Cross-tenant ids resolve to `404`.
3. Every new tenant collection **must** have: `restaurantId` (required ObjectId, indexed first in every compound index) + a cross-tenant test (create in A, read/update/delete as B ⇒ 404/0 matched).
4. Aggregations and `$lookup`: tenant `$match` is the first stage (plugin); `$lookup` targets must also be tenant-scoped collections and joined with `restaurantId` equality.
5. Transactions run inside the same tenant context.

### 3.1 Authorization matrix (per-collection, enforced in services + `requireRole`)
| Collection | superadmin | owner | manager | cashier | waiter | kitchen | customer (table JWT) |
|---|---|---|---|---|---|---|---|
| restaurants | CRUD (all) | R/U own (limited fields) | R own | R own (name, rates) | R own (name) | R own (name) | R public subset |
| users | C (owner only) | CRUD (own tenant) | R | — | — | — | — |
| tables, categories, menuItems | — | CRUD | CRUD | R | R | R | R (menu, via public endpoint, active+available only) |
| orders | — | R/U (status) | R/U | R | C/R/U (confirm, serve) | R/U (prep status) | C/R **own table only**, cancel while `placed` |
| tableSessions | — | R/U | R/U | R/U | R | — | — |
| payments | — | CR | CR | CR | — | — | — |
| refunds | — | CRU (approve/deny) | CRU (approve/deny) | C/R + submit an approver's PIN decision | — | — | — |
| calls | — | R/U | R/U | R/U (sees and clears "bill please") | R/U | — | C (cooldown) |
| pushSubscriptions (D96) | — | own phone C/D | own phone C/D | own phone C/D | own phone C/D | own phone C/D | — |
| feedback (D94) | — | R | R | — | — | — | C own served/paid order once (anonymous) |
| auditLogs | — (own platform rows) | R | R | — | — | — | — |
| subscriptionPayments (D67) | R all, confirm/reject | C/R own (owner only) | — | — | — | — | — |

---

## 4. Authentication & token flow

```mermaid
sequenceDiagram
  participant B as Browser (SPA)
  participant A as API
  participant D as MongoDB
  Note over B,A: Email login (owner/manager/cashier/superadmin)
  B->>A: POST /auth/login {email,password}
  A->>D: users.findOne({email}) [unscoped] (+dummy bcrypt if missing)
  A->>D: refreshTokens.create({jti,familyId,userId,expiresAt})
  A-->>B: 200 {accessToken(15m), user} + Set-Cookie rq_refresh (httpOnly, Secure, SameSite=Strict, path=/api/v1/auth)
  Note over B,A: PIN login (waiter/kitchen)
  B->>A: POST /auth/pin-login {restaurantSlug,pin}
  A->>D: restaurants.findOne({slug}); users.find({role in waiter,kitchen,isActive}) [tenant-scoped]; bcrypt compare
  A-->>B: 200 (same shape)
  Note over B,A: Silent refresh (on 401 or app start)
  B->>A: POST /auth/refresh (cookie)
  A->>D: refreshTokens.findOne({jti}); claim usedAt (atomic) ; issue new jti same familyId
  A-->>B: 200 new accessToken + rotated cookie
  Note over B,A: Reuse after 10s grace => revoke whole family => 401 REFRESH_REUSED
  Note over B,A: Customer (no account)
  B->>A: GET /public/r/:slug/t/:qrToken
  A->>D: tables.findOne({qrToken}) [unscoped] -> verify slug & active & restaurant not suspended
  A-->>B: 200 {restaurant,table,menu, sessionToken(JWT typ=table, 4h)}
```

**Token claims**
| Token | Secret | TTL | Claims |
|---|---|---|---|
| access | `JWT_ACCESS_SECRET` | 15 min | `sub` userId, `role`, `restaurantId` (null for superadmin) |
| refresh | `JWT_REFRESH_SECRET` | 30 d | `sub`, `jti`, `fam` |
| table | `JWT_TABLE_SECRET` ✔B | 4 h (`TABLE_TOKEN_TTL`) | `typ:'table'`, `restaurantId`, `tableId`, `rot` (= table `qrRotatedAt` ms at issue, 0 if never; regenerating the QR changes it and kills older sessions exactly), `ge` (= table `guestEpoch` ms at issue; optional, missing = 0 so tokens issued before it existed keep working until the table's first close). When the table's session closes `guestEpoch` moves on: a token with an older `ge` still reads its OWN party's orders (`authenticateTable` sets `req.table.stale`; `GET /public/orders/:id` is limited to `placedAt` between `ge` and the close) but gets no socket, and the customer write routes (`requireFreshTable`: place order, cancel, call) answer `401 TABLE_TOKEN_INVALID`; a new QR scan issues a token with the current `ge` |

**Lockouts:** email 5 fails → `lockedUntil` +5 min · PIN login 5 fails / (slug,IP) / 5 min (rate-limit) · refund PIN 3 fails per (approver, requester) pair → `approvalAttempts.lockedUntil` +5 min (`PIN_LOCKED`; a cashier can lock only themselves out of a manager), plus a per-approver brake at 12 strikes / 15 min across all requesters.
**Suspension:** `subscriptionStatus=suspended` ⇒ login & refresh refused (`ACCOUNT_SUSPENDED`), public ordering `ORDERS_DISABLED`.

---

## 5. Cross-collection business invariants (each has a test in Phase 4)
1. Order `total` equals recomputation from its own `items` + stored rate snapshots; never from client input.
2. An order's `tableId`, `sessionId`, items' `menuItemId` all belong to the **same** `restaurantId`.
3. At most **one open `tableSession`** per table (partial unique index).
4. `orders.clientOrderId` and `payments.idempotencyKey` replays return the original document, never a duplicate.
5. A `paid` order has exactly one `paymentId`; `Σ approved refunds ≤ payment.amount`.
6. A payment's `amount` equals Σ `total` of its `orderIds`; all those orders were `served` and unpaid.
7. `trxId` is unique per restaurant (cashier payments) and, for `subscriptionPayments`, unique across the whole platform; a restaurant has at most one `pending` subscription payment (D67).
8. `auditLogs` and decided `refunds` are immutable.
9. Soft-deleted menu items (`isActive:false`) remain resolvable for historical orders (snapshots make this display-safe) and are excluded from public menus.
10. Deleting a table/category with dependants is refused (`409 IN_USE`) — deactivate instead.

---

## 6. Data lifecycle
- **Retention:** orders, payments, refunds, auditLogs kept indefinitely in MVP (financial records), **except** a restaurant that never paid and is not in a group: the super admin may delete it with all its data (D82, `DELETE /super/restaurants/:id`). `calls` TTL 30 d. `refreshTokens` TTL by `expiresAt`.
- **Backups:** Atlas continuous/daily snapshots; monthly restore drill.
- **PII:** staff name/email only. No customer PII in MVP.
- **Seeds:** `npm run seed` (✔B) creates superadmin (from env) + demo restaurant `demo`; extend (P2) with categories/items/tables for local dev. Seeds never run in production except the superadmin bootstrap.
- **Migrations:** `src/scripts/migrations/NNN-*.js`, idempotent, run manually/CI before deploy; `autoIndex:false` in production.
