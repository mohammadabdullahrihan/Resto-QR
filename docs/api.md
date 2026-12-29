# RestoQR API reference

> **Generated** from the Express route table by `npm run docs:api` (backend). Do not edit by hand: `tests/apiDocs.test.js` fails when this file and the code disagree.
> Behaviour, status codes and response shapes are specified in `02_AppFlow.md` (§2.5 error codes, §3 state machines, §5 endpoints); this file is the complete list of routes and who may call them.

111 routes. Base path `/api/v1`. Errors are always `{ "error": { "code", "message", "details"? } }`. "Who" lists the roles that pass the route's role check; tenant isolation applies to everything except the platform (`superadmin`) and public routes.

## /

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/` | public | — | — |

## audit

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/audit` | owner, manager (staff token) | query: limit?: integer, cursor?: string, action?: enum(43 values), actorId?: string, from?: string, to?: string | — |

## auth

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| POST | `/api/v1/auth/2fa/activate` | superadmin (staff token (also limited sessions)) | body: code: string | login: 10 failures / 15 min / IP |
| POST | `/api/v1/auth/2fa/enroll` | superadmin (staff token (also limited sessions)) | — | login: 10 failures / 15 min / IP |
| POST | `/api/v1/auth/2fa/verify` | public | body: challengeToken: string, code: string | login: 10 failures / 15 min / IP |
| POST | `/api/v1/auth/change-password` | staff token (also limited sessions) | body: currentPassword: string, newPassword: string | login: 10 failures / 15 min / IP |
| POST | `/api/v1/auth/google` | public | body: idToken: string, captchaToken?: string | Google sign-in: 20 / 15 min / IP |
| GET | `/api/v1/auth/google/config` | public | — | — |
| POST | `/api/v1/auth/google/register` | public | body: idToken: string, captchaToken?: string, restaurantName: string, restaurantSlug? | self-registration: 5 / hour / IP |
| POST | `/api/v1/auth/login` | public | body: email: string, password: string | login: 10 failures / 15 min / IP |
| POST | `/api/v1/auth/logout` | public | — | — |
| GET | `/api/v1/auth/me` | staff token (also limited sessions) | — | — |
| POST | `/api/v1/auth/pin-login` | public | body: restaurantSlug: string, pin: string | PIN login: 5 failures / 5 min / restaurant+IP, PIN login: 30 failures / 15 min / restaurant |
| POST | `/api/v1/auth/refresh` | public | — | — |

## calls

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/calls` | owner, manager, waiter, cashier (staff token) | query: status?: open\|handled, limit?: integer | — |
| PATCH | `/api/v1/calls/:id/handle` | owner, manager, waiter, cashier (staff token) | params: id: string | — |

## feedback

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/feedback` | owner, manager (staff token) | query: limit?: integer, cursor?: string | — |
| GET | `/api/v1/feedback/summary` | owner, manager (staff token) | — | — |

## health

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/health` | public | — | — |

## kitchen

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/kitchen/orders` | kitchen, manager, owner (staff token) | query: status?: string, cursor?: string, limit?: integer | — |
| PATCH | `/api/v1/kitchen/orders/:id/items/:itemId` | kitchen, manager, owner (staff token) | params: id: string, itemId: string<br>body: status: preparing\|ready | — |

## menu

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/menu/categories` | owner, manager, cashier, waiter, kitchen (staff token) | — | — |
| POST | `/api/v1/menu/categories` | owner, manager (staff token) | body: nameBn: string, nameEn?: string, isActive?: boolean | — |
| DELETE | `/api/v1/menu/categories/:id` | owner, manager (staff token) | params: id: string | — |
| PATCH | `/api/v1/menu/categories/:id` | owner, manager (staff token) | params: id: string<br>body: nameBn?: string, nameEn?: string, isActive?: boolean | — |
| PUT | `/api/v1/menu/categories/order` | owner, manager (staff token) | body: ids: string[] | — |
| GET | `/api/v1/menu/items` | owner, manager, cashier, waiter, kitchen (staff token) | query: categoryId?: string, active?: true\|false, available?: true\|false | — |
| POST | `/api/v1/menu/items` | owner, manager (staff token) | body: categoryId: string, nameBn: string, nameEn?: string, descriptionBn?: string, price: integer, image?, variants?: object[], isAvailable?: boolean, isActive?: boolean, prepTimeMin?: integer, stockQty?, tags?: string[], allergens?: string[] | — |
| DELETE | `/api/v1/menu/items/:id` | owner, manager (staff token) | params: id: string | — |
| GET | `/api/v1/menu/items/:id` | owner, manager, cashier, waiter, kitchen (staff token) | params: id: string | — |
| PATCH | `/api/v1/menu/items/:id` | owner, manager (staff token) | params: id: string<br>body: categoryId?: string, nameBn?: string, nameEn?: string, descriptionBn?: string, price?: integer, image?, variants?: object[], isAvailable?: boolean, isActive?: boolean, prepTimeMin?: integer, stockQty?, tags?: string[], allergens?: string[], sortOrder?: integer | — |
| PATCH | `/api/v1/menu/items/:id/availability` | owner, manager, kitchen (staff token) | params: id: string<br>body: isAvailable: boolean | — |

## orders

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/orders` | owner, manager, cashier, waiter, kitchen (staff token) | query: status?: string, tableId?: string, since?: string, cursor?: string, limit?: integer | — |
| POST | `/api/v1/orders` | owner, manager, waiter (staff token) | body: clientOrderId: uuid, tableId: string, items: object[], tableNote?: string | — |
| GET | `/api/v1/orders/:id` | owner, manager, cashier, waiter, kitchen (staff token) | params: id: string | — |
| PATCH | `/api/v1/orders/:id/cancel` | owner, manager, waiter (staff token) | params: id: string<br>body: reasonCode?: customer_request\|kitchen_issue\|out_of_stock\|duplicate\|other, note?: string | — |
| PATCH | `/api/v1/orders/:id/confirm` | owner, manager, waiter (staff token) | params: id: string<br>body: items?: object[] | — |
| PATCH | `/api/v1/orders/:id/reject` | owner, manager, waiter (staff token) | params: id: string<br>body: reasonCode: out_of_stock\|wrong_table\|duplicate\|kitchen_closed\|other, note?: string | — |
| PATCH | `/api/v1/orders/:id/status` | owner, manager, cashier, waiter, kitchen (staff token) | params: id: string<br>body: status: preparing\|ready\|served | — |

## outlets

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/outlets` | owner (staff token) | — | — |
| POST | `/api/v1/outlets/copy-menu` | owner (staff token) | body: fromRestaurantId: string | — |
| GET | `/api/v1/outlets/overview` | owner (staff token) | — | — |
| GET | `/api/v1/outlets/report` | owner (staff token) | query: from?: string, to?: string | — |
| POST | `/api/v1/outlets/switch` | owner (staff token) | body: restaurantId: string | outlet switch: 30 / 10 min / user |

## payments

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| POST | `/api/v1/payments` | owner, manager, cashier (staff token) | body: sessionId: string, orderIds: string[], method: cash\|bkash\|nagad\|card, tip?: integer, tendered?: integer, trxId?: string, idempotencyKey: uuid | — |

## public

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| POST | `/api/v1/public/calls` | table token | body: type: waiter\|bill | — |
| POST | `/api/v1/public/chat/message` | public | body: chatToken: string, message: string, history?: object[], lang?: bn\|en | chat message: 30 / hour / IP, chat message: 8 / min / chat token |
| POST | `/api/v1/public/chat/start` | public | body: name: string, phone: string, lang?: bn\|en, website?: string | chat start: 10 / hour / IP |
| POST | `/api/v1/public/contact` | public | body: name: string, phone: string, email?: string, restaurantName?: string, message: string, lang?: bn\|en, website?: string | contact form: 5 / hour / IP |
| GET | `/api/v1/public/offer` | public | — | QR entry: 120 / 10 min / IP |
| POST | `/api/v1/public/orders` | table token | body: clientOrderId: uuid, items: object[], tableNote?: string | — |
| GET | `/api/v1/public/orders/:id` | table token | params: id: string | — |
| POST | `/api/v1/public/orders/:id/cancel` | table token | params: id: string | — |
| POST | `/api/v1/public/orders/:id/feedback` | table token | params: id: string<br>body: rating: integer, comment?: string | — |
| GET | `/api/v1/public/r/:slug/t/:qrToken` | public | params: slug: string, qrToken: string<br>query: visitor?: string | QR entry: 120 / 10 min / IP |

## push

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/push/config` | owner, manager, cashier, waiter, kitchen (staff token) | — | — |
| DELETE | `/api/v1/push/subscribe` | owner, manager, cashier, waiter, kitchen (staff token) | body: endpoint: string | — |
| POST | `/api/v1/push/subscribe` | owner, manager, cashier, waiter, kitchen (staff token) | body: endpoint: string, keys: object | — |

## refunds

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/refunds` | owner, manager, cashier (staff token) | query: limit?: integer, cursor?: string, status?: requested\|approved\|denied, paymentId?: string | — |
| POST | `/api/v1/refunds` | owner, manager, cashier (staff token) | body: paymentId: string, orderId: string, amount: integer, reasonCode: wrong_item\|quality_issue\|long_wait\|duplicate_charge\|customer_cancelled\|other, note?: string | — |
| PATCH | `/api/v1/refunds/:id/approve` | owner, manager, cashier (staff token) | params: id: string<br>body: approverId: string, pin: string, note?: string | approve/deny: 10 failures / 5 min / user |
| PATCH | `/api/v1/refunds/:id/deny` | owner, manager, cashier (staff token) | params: id: string<br>body: approverId: string, pin: string, note?: string | approve/deny: 10 failures / 5 min / user |
| GET | `/api/v1/refunds/approvers` | owner, manager, cashier (staff token) | — | — |

## reports

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/reports/sales` | owner, manager (staff token) | query: from?: string, to?: string | — |
| GET | `/api/v1/reports/top-items` | owner, manager (staff token) | query: from?: string, to?: string, limit?: integer | — |

## restaurant

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/restaurant` | owner, manager, cashier, waiter, kitchen (staff token) | — | — |
| PATCH | `/api/v1/restaurant` | owner (staff token) | body: name?: string, phone?: string, address?: string, vatPercent?: number, serviceChargePercent?: number, requireWaiterConfirm?: boolean, ordersEnabled?: boolean, logo? | — |

## sessions

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/sessions` | owner, manager, cashier, waiter (staff token) | query: status?: open\|billing, limit?: integer | — |
| GET | `/api/v1/sessions/:id` | owner, manager, cashier, waiter (staff token) | params: id: string | — |
| POST | `/api/v1/sessions/:id/bill` | owner, manager, cashier (staff token) | params: id: string | — |
| POST | `/api/v1/sessions/:id/close` | owner, manager (staff token) | params: id: string<br>body: note?: string | — |

## subscription

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/subscription` | owner (staff token) | — | — |
| POST | `/api/v1/subscription/payments` | owner (staff token) | body: method: bkash\|nagad, trxId: string, senderNumber: string, restaurantIds?: string[] | — |

## super

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/super/inquiries` | superadmin (staff token) | query: status?: new\|read\|handled, limit?: integer, cursor?: string | — |
| PATCH | `/api/v1/super/inquiries/:id` | superadmin (staff token) | params: id: string<br>body: status: new\|read\|handled | — |
| DELETE | `/api/v1/super/offer` | superadmin (staff token) | — | — |
| GET | `/api/v1/super/offer` | superadmin (staff token) | — | — |
| PUT | `/api/v1/super/offer` | superadmin (staff token) | body: regularPaisa: integer, offerPaisa: integer, endsAt: string, labelBn?: string, labelEn?: string | — |
| GET | `/api/v1/super/restaurants` | superadmin (staff token) | query: limit?: integer, cursor?: string | — |
| POST | `/api/v1/super/restaurants` | superadmin (staff token) | body: name: string, slug: string, vatPercent?: number, serviceChargePercent?: number, plan?: free\|qr_basic\|qr_kitchen, phone?: string, address?: string, owner: object | — |
| DELETE | `/api/v1/super/restaurants/:id` | superadmin (staff token) | params: id: string<br>body: confirmSlug: string | — |
| GET | `/api/v1/super/restaurants/:id` | superadmin (staff token) | params: id: string | — |
| POST | `/api/v1/super/restaurants/:id/outlets` | superadmin (staff token) | params: id: string<br>body: name: string, slug: string, phone?: string, address?: string | — |
| PATCH | `/api/v1/super/restaurants/:id/suspend` | superadmin (staff token) | params: id: string | — |
| PATCH | `/api/v1/super/restaurants/:id/unsuspend` | superadmin (staff token) | params: id: string | — |
| GET | `/api/v1/super/restaurants/:id/view/audit` | superadmin (staff token) | params: id: string<br>query: limit?: integer, cursor?: string, action?: enum(43 values), actorId?: string, from?: string, to?: string | — |
| GET | `/api/v1/super/restaurants/:id/view/menu` | superadmin (staff token) | params: id: string<br>query: categoryId?: string, active?: true\|false, available?: true\|false | — |
| GET | `/api/v1/super/restaurants/:id/view/overview` | superadmin (staff token) | params: id: string | — |
| GET | `/api/v1/super/restaurants/:id/view/refunds` | superadmin (staff token) | params: id: string<br>query: limit?: integer, cursor?: string, status?: requested\|approved\|denied, paymentId?: string | — |
| GET | `/api/v1/super/restaurants/:id/view/reports/sales` | superadmin (staff token) | params: id: string<br>query: from?: string, to?: string | — |
| GET | `/api/v1/super/restaurants/:id/view/reports/top-items` | superadmin (staff token) | params: id: string<br>query: from?: string, to?: string, limit?: integer | — |
| GET | `/api/v1/super/restaurants/:id/view/staff` | superadmin (staff token) | params: id: string<br>query: limit?: integer, cursor?: string, role?: owner\|manager\|cashier\|waiter\|kitchen, active?: true\|false | — |
| GET | `/api/v1/super/restaurants/:id/view/tables` | superadmin (staff token) | params: id: string<br>query: active?: true\|false | — |
| GET | `/api/v1/super/restaurants/idle` | superadmin (staff token) | query: days?: integer | — |
| GET | `/api/v1/super/subscription-payments` | superadmin (staff token) | query: status?: pending\|confirmed\|rejected\|all, restaurantId?: string, limit?: integer, cursor?: string | — |
| POST | `/api/v1/super/subscription-payments/:id/confirm` | superadmin (staff token) | params: id: string | — |
| POST | `/api/v1/super/subscription-payments/:id/reject` | superadmin (staff token) | params: id: string<br>body: reason: string | — |

## tables

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/tables` | owner, manager, cashier, waiter, kitchen (staff token) | query: active?: true\|false | — |
| POST | `/api/v1/tables` | owner, manager (staff token) | body: label: string, section?: string, capacity?: integer, kind?: dine\|takeaway | — |
| DELETE | `/api/v1/tables/:id` | owner, manager (staff token) | params: id: string | — |
| GET | `/api/v1/tables/:id` | owner, manager, cashier, waiter, kitchen (staff token) | params: id: string | — |
| PATCH | `/api/v1/tables/:id` | owner, manager (staff token) | params: id: string<br>body: label?: string, section?: string, capacity?: integer, isActive?: boolean | — |
| POST | `/api/v1/tables/:id/rotate-qr` | owner, manager (staff token) | params: id: string | — |

## uploads

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| POST | `/api/v1/uploads/sign` | owner, manager (staff token) | body: kind: menu\|logo | upload signature: 30 / 10 min / user |

## users

| Method | Path | Who | Request | Limits |
|---|---|---|---|---|
| GET | `/api/v1/users` | owner, manager (staff token) | query: limit?: integer, cursor?: string, role?: owner\|manager\|cashier\|waiter\|kitchen, active?: true\|false | — |
| POST | `/api/v1/users` | owner (staff token) | body: name: string, role: owner\|manager\|cashier\|waiter\|kitchen, email?: string, pin?: string | — |
| GET | `/api/v1/users/:id` | owner, manager (staff token) | params: id: string | — |
| PATCH | `/api/v1/users/:id` | owner (staff token) | params: id: string<br>body: name?: string, email?: string, role?: waiter\|kitchen\|cashier\|manager | — |
| POST | `/api/v1/users/:id/deactivate` | owner (staff token) | params: id: string | — |
| POST | `/api/v1/users/:id/reactivate` | owner (staff token) | params: id: string | — |
| POST | `/api/v1/users/:id/reset-pin` | owner (staff token) | params: id: string<br>body: pin: string | — |
