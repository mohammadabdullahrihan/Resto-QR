# 01 — Product Requirements (PRD)

> Status: **LOCKED for MVP**. Source of truth for *what* we build and *what we refuse to build*.
> Origin: `RestoQR — পূর্ণাঙ্গ প্রজেক্ট প্ল্যান.txt` (repo root, Bangla). If this file and the plan disagree, this file wins; deltas are listed in §9.
> Read order for agents: 01 → 02 → 03 → 04 → 05 → 06. Do not start a task before reading all six.

---

## 1. Core problem

Small and mid-size Bangladeshi restaurants, cafés and food courts lose money and time on dine-in ordering:

| # | Problem | Evidence in the plan |
|---|---------|----------------------|
| P1 | Handwritten tickets get lost or misread; waiters walk to the kitchen repeatedly | §প্রজেক্ট সারসংক্ষেপ |
| P2 | Marketplaces (Foodpanda) charge up to ~35% commission and settle slowly; owners want their own order channel | §সমস্যা |
| P3 | Existing software hides QR ordering / KDS behind expensive tiers (LendenPro Premium ৳1,499/mo), omits it from free tiers (Rosuii), or stops working without internet | §মার্কেট |
| P4 | No audit trail for refunds (Rosuii gap) → owner distrust, cash leakage | §পজিশনিং |

**One-sentence product:** a Bangla-first, offline-tolerant, zero-commission QR ordering SaaS where a **waiter must confirm every QR order before it reaches the kitchen**.

## 2. Positioning (the five differentiators — each must be visibly true in the MVP)

1. **Waiter-first workflow** — customer order → waiter tablet → (confirm/edit/reject) → kitchen. Never straight to kitchen.
2. **Offline-tolerant staff apps** — waiter/kitchen keep working with no internet (cached menu, IndexedDB outbox, idempotent sync).
3. **Zero commission** — flat subscription; the system never takes a per-order fee.
4. **Local language & payments** — full Bangla UI; bKash/Nagad recorded manually in MVP (gateway = later).
5. **Free tier includes QR ordering** (limits enforced in a later phase, not MVP).

**Honest limits (must be repeated in UI copy / sales material, never hidden):**
- A customer's QR order travels over the **cloud**. If the restaurant's own broadband is down but the customer has mobile data, it works. If no one has any connectivity, the **waiter takes the order manually** on the offline-capable staff app.
- "Save Foodpanda commission" is true **only** for the restaurant's own takeaway/delivery link (post-MVP). Do not claim it for table QR.

## 3. Target personas

| Persona | Who | Device | Primary job | Pain today |
|---|---|---|---|---|
| **Customer (diner)** | Walk-in guest at a table | Own phone, browser, no login; installing the guest app is optional (D99) | Scan, browse, order, track, call waiter | Waits to flag a waiter; unclear order status |
| **Waiter** | Floor staff | Shared tablet/phone | Verify, edit, confirm/reject orders; take orders manually; answer calls | Mis-heard orders; trips to kitchen |
| **Kitchen (chef)** | Line cook / expo | Wall screen / tablet | See confirmed tickets, advance status | Lost/illegible tickets |
| **Cashier** | Front desk | Mac/PC/tablet | Bill a table, record payment, request refund | Manual bill math, no record |
| **Manager** | Shift lead | PC/tablet | Menu & prices, approve refunds (PIN + reason), reports | No refund control |
| **Owner** | Decision maker | PC/phone | Reports, staff, plan/billing | No visibility |
| **Super admin** | Us (platform operator) | PC | Onboard restaurants, plans, support | — |

**Primary buyer persona:** an owner-operator of a small restaurant/café who cannot afford a full POS and resents marketplace commission. **Decision maker = owner.**

## 4. Roles & permission matrix (MVP)

`✔` allowed, `—` denied. Enforced on the **server** per route (`requireRole`); UI guards are cosmetic.

| Capability | customer | waiter | kitchen | cashier | manager | owner | superadmin |
|---|---|---|---|---|---|---|---|
| View menu via table QR | ✔ | | | | | | |
| Place / track own-table order | ✔ | | | | | | |
| Call waiter / request bill | ✔ | | | | | | |
| See new orders (`placed`) | | ✔ | — | ✔(read) | ✔ | ✔ | — |
| Confirm / edit / reject order | | ✔ | — | — | ✔ | ✔ | — |
| Create order on behalf of table | | ✔ | — | — | ✔ | ✔ | — |
| See confirmed orders / change prep status | | ✔(`served` only) | ✔ | — | ✔ | ✔ | — |
| Generate bill, record payment | | — | — | ✔ | ✔ | ✔ | — |
| Request refund | | — | — | ✔ | ✔ | ✔ | — |
| **Approve refund (manager PIN + reason)** | | — | — | — | ✔ | ✔ | — |
| Close a table without payment (a party walked out; writes the unpaid orders off, audited) | | — | — | — | ✔ | ✔ | — |
| Menu / table / QR CRUD | | — | — | — | ✔ | ✔ | — |
| Flip a dish sold out / back (শেষ/আছে switch only) | | — | ✔ | — | ✔ | ✔ | — |
| Reports | | — | — | — | ✔ | ✔ | — |
| Staff CRUD, PIN reset, restaurant settings | | — | — | — | — | ✔ | — |
| Restaurants / plans / invoices (cross-tenant) | | — | — | — | — | — | ✔ |

## 5. MVP user stories

Format: **US-ID — As a …, I want …, so that …** · *Acceptance criteria (AC)*. Every AC is testable; Phase 4 of `06_Plan.md` maps each to a test.

### Epic A — Identity & tenancy
- **US-A1** As an owner/manager/cashier I sign in with email + password.
  AC: wrong credentials → generic "wrong email/password" (no account enumeration); 5 failures → 5-min lock; session survives page reload; logout revokes refresh token.
- **US-A2** As a waiter/kitchen user I sign in on a shared tablet with *restaurant code + PIN*.
  AC: 4–6 digits; 5 wrong attempts per (code, IP) → 5-min lock; PIN is unique within a restaurant.
- **US-A3** As the platform operator I create a restaurant with its owner account.
  AC: unique slug; owner can log in immediately; suspended restaurants cannot log in or take orders.
- **US-A4** As any staff member I only ever see my own restaurant's data.
  AC: a request carrying another restaurant's record id returns **404**, never 403/200; verified by automated cross-tenant tests on every collection.

### Epic B — Menu & tables (manager/owner)
- **US-B1** Manage categories (Bangla + optional English name, sort order, active flag).
- **US-B2** Manage menu items: Bangla/English name, description, price (৳), image, variants (name + price delta), availability, prep time, tags.
  AC: image uploads directly to Cloudinary with a server-signed request; server rejects an image whose `publicId` is outside `restoqr/{restaurantId}/menu`; max 5 MB, jpg/png/webp.
- **US-B3** Toggle item "sold out"; all connected clients reflect it within 2 s (`menu:updated`).
- **US-B4** Manage tables (label, section, capacity, active) and print a QR sheet.
  AC: each table has a unique unguessable `qrToken`; "regenerate QR" invalidates the old token immediately; printable sheet shows table label + QR + Bangla instruction text.
- **US-B5** Every price change writes an `auditLogs` row (before/after).

### Epic C — Customer ordering (no login)
- **US-C1** Scan the table QR → mobile-first Bangla menu loads in < 3 s on 4G; text works before images.
- **US-C2** Browse by category, see item detail (including the allergens the owner marked, D93), pick variant, add note, set quantity, manage cart.
- **US-C3** Place order. AC: server recomputes every price (client prices ignored); `clientOrderId` makes retries idempotent; max 30 line items and qty 20 per line; rate-limited per (IP, table).
- **US-C4** Track the order live: *received → confirmed → preparing → ready → served*. AC: updates arrive over WebSocket and fall back to polling when the socket drops. Once confirmed, an estimate "about N minutes" is shown when the dishes carry prep times (D93).
- **US-C5** If the waiter rejects, I see the reason (code + optional note) and can edit the cart and re-order.
- **US-C8** After my order is served I can rate it with 1–5 stars and, if I want, a few words (D94). AC: no name or phone is asked; one rating per order (sending again returns the first); only the owner and manager can read it.
- **US-C6** Tap "Call waiter" or "Request bill". AC: 60-s cooldown per table to prevent spam.
- **US-C7** Order button is disabled with a clear message when the restaurant has `ordersEnabled=false` or is suspended.

### Epic D — Waiter
- **US-D1** See new orders instantly with sound + badge; list sorted oldest first with table label and age.
- **US-D2** Open an order → edit quantities/remove lines/change notes → **Confirm** (goes to kitchen) or **Reject** (reason required).
  AC: confirm after edit stores `confirmedBy`, writes audit rows for edits (before/after); only `placed` orders are editable.
- **US-D3** Take an order manually for a table (also works offline; queued in IndexedDB, synced with the same `clientOrderId` guarantee).
- **US-D4** See calls/bill requests, mark them handled.
- **US-D5** Mark `ready` orders as `served`.
- **US-D6** Always see connection state and unsynced count: "অফলাইন, ৩টি অর্ডার সিঙ্কের অপেক্ষায়".

### Epic E — Kitchen display (KDS)
- **US-E1** Only `confirmed`/`preparing`/`ready` orders appear, oldest first, with elapsed-time timer that changes colour at thresholds (§03 UI spec).
- **US-E2** Advance status per order (`confirmed → preparing → ready`); optionally tick items ready.
- **US-E3** New ticket plays a sound; screen never sleeps (Wake Lock where supported).
- **US-E4** No images on KDS (name, qty, variant, note only).

### Epic F — Billing, refunds, reports
- **US-F1** Cashier opens a table's session, sees all unpaid `served` (or any non-cancelled) orders, VAT/service charge computed server-side, and records payment: cash, or bKash/Nagad with **TrxID** (unique).
  AC: double submit never creates two payments; paid orders become `paid`; session closes when every order is paid or cancelled.
- **US-F2** Cashier requests a refund (amount ≤ remaining refundable, reason code required). A **manager/owner enters their PIN** on the same device to approve.
  AC: 3 wrong approval PINs → 5-min lock on that approver; every request/approval/denial writes an immutable `auditLogs` row; refunds are append-only (no edit/delete).
- **US-F3** Manager sees basic sales report (date range → orders, gross, VAT, service charge, refunds, net) and top items.
- **US-F4** Manager can view the audit log (read-only, filter by action/actor/date).
- **US-F5** Owner and manager read the guests' ratings (D94): the average, how many of each star, and the newest comments with their order and table.
- **US-C9** I can order for pickup from the restaurant's takeaway link (D98). AC: I scan or open the link, see the same menu, order without paying now, and get a big order number; the counter accepts it, the kitchen cooks it, the page tells me when to pick it up; I pay the cashier at the counter, and no name or phone is asked. I cannot call a waiter or ask for a bill from it.
- **US-C10** I can keep RestoQR as an app on my phone and, next time, open it and scan the table's QR (D99). AC: installing is optional, offered as a small card (menu, tracking page, scan screen) only when the browser itself offers it, and "Not now" hides it for two weeks; the app opens a scan screen, not the staff login; only a RestoQR table QR is accepted; where the browser cannot read QR (iPhone Safari) I am told to use the phone's camera app.
- **US-F8** The owner can turn the takeaway link on from the tables page and print or copy it (D98). AC: one link per restaurant; every takeaway order is its own bill for the cashier.
- **US-F7** Staff can turn on alerts on their own phone (D96). AC: the browser's own permission question, once; a new guest order reaches waiters, managers and owners, a confirmed order reaches the kitchen, a call reaches floor staff and a bill request also the cashier, each as one short line (what and which table, never money or guest text); nothing is sent while the app is open in front; it is off, and the control hidden, where the server has no keys or the phone cannot do it.
- **US-F6** The owner can give a dish a stock count (D95). AC: blank = not counted; the count drops by the ordered quantity when the waiter confirms (not when the guest places, not for rejected orders); it never goes below 0 and never blocks an order by itself; at 0 the dish becomes sold out; a manager cancelling a confirmed order gives the quantity back; restocking a dish that ran out puts it back on sale; guests never see the number.

### Epic G — Offline & PWA
- **US-G1** Staff apps are installable (PWA) and load the shell with no network.
- **US-G2** Menu JSON cached stale-while-revalidate; Cloudinary images cache-first, capped.
- **US-G3** Outbox sync triggers: `online` event, tab foreground, every 30 s; exponential backoff; server dedups by `clientOrderId`.

### Epic H — Public website (added 2026-12-20, decision D24; grown from one page to a small site 2026-12-26, decision D41)
- **US-H1** A visitor who opens the site signed out sees, in Bangla (English one tap away), what RestoQR is, who it is for, how an order travels from table to cashier, what each role gets and what it does **not** do (it never holds the restaurant's money), without having to log in first.
- **US-H2** From every page a staff member or owner reaches **Login** in one tap; a restaurant that wants RestoQR can **contact** the team (phone/WhatsApp, shown only when the contact number is configured). The Contact page also has a **contact form** (D43): name, phone, an optional email and restaurant name, a message. A submission is **stored** and shown in the super admin's inbox; nothing is emailed or texted (NG-15 stays: no email/SMS service).
- **US-H5 (D43)** The super admin sees every contact-form submission in an **Inquiries** screen (newest first, new ones counted and marked), can open one, mark it read or handled, and call or WhatsApp the person from there. A visitor who submits sees a clear confirmation (and an error with their text kept if it fails or they submit too often). Spam is held back by a hidden trap field, a rate limit per address and field limits; the form never shows or stores anything beyond what the visitor typed.
- **US-H4 (D41)** The public site is several pages, not one scroll, so a visitor and a search engine can find each topic on its own address: Home (short), Features, How it works, Pricing (with the questions people ask), About and Contact. Every page has its own title and description, the same header (with Login) and footer, and works in Bangla and English.
- **US-H3** A signed-in user opening `/` still goes straight to their role home; an installed staff PWA (standalone display mode) opens on `/login`, never on this page.
- The pages make only claims the product keeps today (see the Epic list above): the one price line the owner approved (D29), no customer logos, no testimonials, no invented numbers, no team photos or founder story that the owner has not supplied (the About page says what the product is and is not, and who runs it only when the owner provides that text).

## 6. Success metrics

Targets are **deliberately blank until the pilot baseline exists** (plan §KPI: "pilot-এর পরে বসাবেন"). Measure, don't assume.

| Metric | Definition | Source | Target |
|---|---|---|---|
| QR order share | `source=qr` ÷ all dine-in orders | `orders` | set after baseline |
| Order → confirm time | mean(`confirmedAt − placedAt`) | `orders` | set after baseline |
| Wrong / rejected / edited rate | rejected + edited ÷ placed | `orders`, `auditLogs` | set after baseline |
| Stuck-in-outbox wait | mean time an item sits in IndexedDB | client telemetry (Sentry breadcrumb) | set after baseline |
| Avg order value | before vs after pilot (do **not** assume +15–30%) | `orders` | measured only |
| Pilot → paid conversion | paid ÷ pilot restaurants | business | ≥ 1 of 1–2 pilots |
| Support hours / restaurant / month | manual log | ops | track |

**Engineering health gates (hard, not aspirational):**
- 0 cross-tenant leaks in the automated suite (blocks merge).
- Order → KDS latency p95 < 2 s on a normal connection (server-side timestamps).
- Customer menu LCP < 2.5 s on throttled 4G; staff apps usable (shell loads) offline.
- No unhandled 5xx in the pilot month without a Sentry issue + fix.

## 7. Out of scope — **Non-Goals (strict)**

If a task needs anything below, **stop and ask the owner**. Do not "just add it".

| ID | Non-goal | Why / when |
|---|---|---|
| NG-01 | Online payment gateway (SSLCommerz / ShurjoPay / aamarPay / bKash / Nagad merchant API) | Plan Phase 2. MVP = cash + manually entered TrxID. **★ Parked until RestoQR earns income (D92).** |
| NG-02 | Split bills, itemised separate bills, receipt printing | Phase 2 (bill is one total per session; **D97 narrow lift:** the cashier screen has a *calculator* that shows what each person owes when the table shares one bill, nothing is recorded per person, and there are still no partial payments or several methods on one bill; browser print of a plain bill is allowed, no thermal-printer integration). *D70: the public site lists a thermal receipt printer as "coming"; it is still not built.* |
| NG-03 | Subscription billing, plan-limit enforcement (free: 2 tables / 50 orders), invoices | Phase 2. Schema fields exist; **no enforcement logic** in MVP. **Lifted narrowly by D67:** a *manual payment record* (the restaurant owner submits a bKash/Nagad TrxID, the super admin confirms it by hand, which extends `paidUntil` by 30 days) is built. Plan limits, invoices and automatic locking stay out. |
| NG-04 | ~~Multi-branch per restaurant~~ | **Lifted by the owner on 2026-12-28 (D71), narrowly:** one restaurant is still one location. Several outlets of one owner form a *group* of separate restaurant accounts; the group owner gets one login, an outlet switcher, a combined sales view and a menu copy. Still out: shared stock, a shared customer list, per-outlet roles inside one account, a self-service "add outlet" (the super admin adds it, billed by hand at +৳1,000/month). |
| NG-05 | Restaurant's own takeaway/delivery order link | Phase 2, **except** one narrow lift (D98): a **takeaway link** the restaurant shares or prints as a QR; the guest orders from the phone, a person at the counter accepts the order, and the guest **pays at the counter** when picking it up (a numbered ticket, no name or phone). Still forbidden: delivery, delivery addresses and fees, online payment, scheduled pickup times. |
| NG-06 | Foodpanda/Pathao import (auto or manual-entry tool) | Phase 3. |
| NG-07 | Inventory, advanced reports, accounting CSV, upsell suggestions | Phase 3, **except** one narrow lift (D95): an optional per-dish stock count that goes down when the waiter confirms an order and sells the dish out at 0. Still out: ingredients and recipes, purchasing, supplier or cost tracking, stock history reports, warnings sent outside the app. |
| NG-08 | Local-node / LAN-only server (Wi-Fi up, internet down) | Experimental Phase 2–3. MVP offline = per-device outbox only. |
| NG-09 | Customer accounts, order history, loyalty, public reviews, tips, reservations | Not planned, **except** two narrow lifts. **(D97) Tips:** the cashier may add a tip to a payment (percentage chips or a typed amount, never more than the bill); it is recorded on that payment as the cashier's own entry and is reported on its own line, outside sales, VAT and net; guests pay no tip online and the system never suggests a tip to guests. **(D94)** an anonymous 1–5 star rating with an optional short comment per order, readable only by the owner and manager. Still forbidden: reviews posted to Google or any public site, steering happy guests to a public review and unhappy ones away from it, any guest name, phone or address, and replies to guests. Customer optional name/phone is **not collected** in MVP. |
| NG-10 | Native iOS/Android apps | PWA only for now. Owner's future direction (D100): one app for the App Store, Google Play and Windows, which would also retire the guest PWA of D99; see `06_Plan.md` "Future plan". Not lifted yet. |
| NG-11 | Discounts / coupons UI | `discount` stays `0`; field exists for later. |
| NG-12 | Multi-language beyond `bn` (default) + `en` (optional) | No third language. |
| NG-13 | Super-admin 2FA **polish** (device management, trusted devices, SMS/email codes) | The API and the minimal login/enrolment screens are built (P1-22, P3-21) and enforced in production; anything beyond TOTP + recovery codes is out. |
| NG-14 | Real-time table-map / floor-plan editor, kitchen printers, ingredient costing | Not planned. *D70: a kitchen token printer is listed on the public site as "coming"; still not built.* |
| NG-15 | Email/SMS notifications (and WhatsApp or any other paid sender) | Not in MVP (password reset is manual via owner/superadmin). **★ Parked until RestoQR earns income (D92).** Free in-app and browser push (D96) is not this NG. |
| NG-16 | Storing card data or holding customer funds | Never. RestoQR does not hold money. |
| NG-17 | Self-service restaurant **checkout**, a pricing table with several plans, blog, testimonials, analytics or cookie tracking on the public page (the **contact form** is allowed since D43: it only stores a message for the super admin; a single **time-limited offer** on the one price is allowed since D63: no checkout, a real end time; **a table comparing RestoQR with named competitors is allowed since D87** (only what their own pages say, no logos, dated); **a package table by number of outlets is allowed since D80**: the same features in every package, only the outlet count and the D76 discount differ, no feature gating) | Needs the subscription work (NG-03) and a pricing decision. **Lifted for one thing (D54, owner):** a restaurant may open its own account with **Google sign-in only** (no passwords, no email sign-up), behind a Cloudflare Turnstile check; the super admin can still create restaurants. There is still no checkout, no plan table and no billing. It does show ONE price line (decision D29, owner-delegated; the owner confirms the figures before the pilot). **D67:** the owner-side subscription page is a TrxID form, not a checkout; no card or gateway. |

## 8. Release gate for the MVP ("Phase 1" of the product plan)

MVP is **done** when one restaurant can run a full dine-in service using only: QR → waiter confirm → KDS → serve → cashier pays, with refunds audited and a day's sales report — **and** all Phase 4 tests in `06_Plan.md` pass, **and** the owner has signed off a one-month pilot checklist.

## 9. Deltas from the original plan (decided here; plan not edited)

| # | Plan said | This PRD/spec decides | Reason |
|---|---|---|---|
| Δ1 | Folders `server/`, `client/` | `restoqr-backend/`, `restoqr-frontend/` | Already created and built. |
| Δ2 | `GET /tables/qr-sheet.pdf` (server PDF) | Printable HTML page in the frontend (`/admin/tables/print`) using browser print | Browser shapes Bengali conjuncts correctly; no PDF dependency. |
| Δ3 | `payments.orderId` (one per order) | `payments.orderIds[]` (one payment may settle several orders of a session) | One TrxID commonly pays a whole table; keeps `trxId` unique. |
| Δ4 | Money as generic number | **Integer paisa** (1 ৳ = 100) everywhere in DB/API | Avoids float rounding errors. |
| Δ5 | Manager PIN for refunds only implied | Manager/owner carry a `pinHash` used **only** to approve refunds (cannot PIN-log-in) | Explicit separation. |
| Δ6 | Plan lists a `plans`/`invoices` build in Phase 2 | Collections specified now, **not implemented** in MVP | Avoid scope creep. |
