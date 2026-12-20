# End-to-end tests (Playwright)

Plan tasks P4-13 (offline shell) and P4-14..P4-19 (journeys E1..E6). Real Chromium, the real API, a production build of
the web app (so the service worker exists), Bangla UI. No local MongoDB, no Docker, no network needed.

```
npm run test:e2e                              # from restoqr-frontend/: builds the app, starts the stack, runs everything
npm run test:e2e -- e2e/specs/e4             # one spec file
E2E_SKIP_BUILD=1 npm run test:e2e             # reuse the last build (.e2e-dist) when you only changed specs
npx playwright show-trace e2e/.results/<test>/trace.zip   # after a failure: trace + screenshot are kept there
```

## Browser

`@playwright/test` is pinned to **1.40.0** (exact) because its Chromium (revision 1091) is the one already cached on the dev
machine (`~/Library/Caches/ms-playwright/chromium-1091`) and it runs on macOS 12. **Do not run `playwright install` there**:
it would fetch a newer browser that does not start. `playwright.config.js` uses that cached browser automatically; set
`CHROME_PATH` to use another Chromium. CI (Linux) installs it with `npx playwright install --with-deps chromium`.

## How the stack works (`e2e/stack.mjs`)

Playwright's `webServer` starts one Node process that:

1. starts `MongoMemoryReplSet` (MongoDB **7.0.14**, same pin as the backend tests; binary from `~/.cache/mongodb-binaries`),
2. sets the API environment (test JWT secrets, `RATE_LIMIT_OFF=1`, `NODE_ENV=development`, background jobs off, bcrypt cost 4),
3. seeds the demo restaurant with the backend's own `seedDemoRestaurant()` and starts the real API + Socket.IO in-process,
4. builds the frontend for production into `.e2e-dist/` and serves it with `vite preview`, which proxies `/api` and
   `/socket.io` to the API. Browser and API are therefore ONE origin: the refresh cookie is `SameSite=Strict`, and the
   service worker works exactly as in production,
5. opens a localhost-only **control channel** (`e2e/lib/stack.js` is its client):
   * `POST /reset` wipes every collection and re-seeds the demo restaurant (each spec calls it first),
   * `GET /table-link?label=N` returns the customer path `/r/demo/t/<qrToken>` of a table,
   * `POST /approval-locks/expire` moves every wrong-PIN approval lock into the past ("five minutes later"),
6. prints `{"web":..,"api":..,"control":..}` on one line and tears everything down on exit.

Ports are fixed so the config can know them: web 47173, API 47100, control 47199 (`E2E_WEB_PORT`, `E2E_API_PORT`,
`E2E_CTRL_PORT` override them). One worker, no parallelism: every spec shares the one database and starts with a reset.

## Writing specs

* One browser **context per person** (`lib/actors.js`: `customerActor`, `pinActor`, `emailActor`), so cookies, IndexedDB and
  service workers never mix. Logins go through the real login screen.
* Strings come from the app's own Bangla locale files through `tr('area.key', vars)` (`lib/i18n.js`); never hard-code copy.
  Dish names are the seeded Bangla names (`DEMO_MENU` in `restoqr-backend/src/scripts/seedData.js`).
* Wait on visible states with `expect(...)`, never on sleeps. Time-dependent server state goes through the control channel.
* `lib/api.js` sets up data through the real HTTP API (e.g. "a served order at table 3") for specs whose subject is a LATER
  step; the step under test always goes through the UI.
* Demo data: VAT 5 %, service charge 5 %; table labels "1".."6"; logins in `CLAUDE.md` / `lib/actors.js`.

## What is covered

| Spec | Task | Covers |
|---|---|---|
| `offline.spec.js` | P4-13 | service worker keeps the shell + menu; customer cannot order offline; waiter order queued and synced; staff cold start offline = login screen |
| `e1-order-to-payment.spec.js` | P4-14 | customer order, waiter edit + confirm, kitchen, serve, cashier cash; server-computed VAT/service |
| `e2-reject-reorder.spec.js` | P4-15 | reject with reason, customer sees it, "আবার অর্ডার", confirm |
| `e3-bkash-trxid.spec.js` | P4-16 | duplicate bKash TrxID refused, valid one accepted |
| `e4-refund-pin-lock.spec.js` | P4-17 | refund request, 3 wrong PINs lock the cashier/approver pair, lock expiry, approval, audit |
| `e5-sold-out-and-price.spec.js` | P4-18 | kitchen sold-out dialog, manager price change, staff screens live, customer told at send, audit |
| `e6-offline-order-to-kitchen.spec.js` | P4-19 | offline waiter order synced, shown once on the kitchen board |

## Known by-design behaviour the specs encode

* A customer's menu is not live: customers get no `menu:updated` (`docs/04 §6`, `backend/tests/sockets.test.js`). They find out
  when sending (`ITEM_UNAVAILABLE`) or on the next visit. Staff screens are live.
* A staff cold start with no network shows the login screen (`bootstrapSession` never invents a session); an app that is
  already running keeps its session (`authenticated_offline`).
