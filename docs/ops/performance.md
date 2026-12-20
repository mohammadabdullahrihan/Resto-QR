# Performance check (P4-20)

`npm run perf` (in `restoqr-backend/`) drives the real API with [autocannon](https://github.com/mcollina/autocannon) (a **dev-only** tool, approved by the owner; k6 would be a separate binary) and then checks the database for lost or wrong writes. The budgets come from `docs/04_TRD.md §8.2`: API p95 under **300 ms for reads** and under **500 ms for writes** (excluding network) at pilot load, order to kitchen-screen socket latency p95 under **2 s**.

```
cd restoqr-backend
npm run perf                     # about 2 minutes; needs ~1 GB RAM and a mongod 7.0.14 binary (same as the tests)
npm run perf -- --wait-idle      # first waits (up to 15 min) until the machine's load average drops below cores/2
npm run perf -- --quick          # a third of the load, only to smoke-test the script
```

Exit code 1 when a p95 budget of a gated scenario is missed, any 5xx, connection error or unexpected status happens, or a database assertion fails. A compact table is printed and the numbers go to `restoqr-backend/scripts/perf/last-run.json` (git-ignored). Environment: `PERF_GATE_ALL=1` also gates the informational scenarios, `PERF_VERBOSE=1` prints progress every 5 s, `PERF_CPUPROF=<dir>` writes a V8 CPU profile of the API process.

## What it does

Everything is self-contained, like the tests: an in-memory MongoDB replica set (7.0.14), the demo restaurant from `src/scripts/seedData.js` plus 24 more tables (30 in all), the real `createApp()` + sockets in a **child process** on an ephemeral port (so the load generator and the API do not share an event loop), `RATE_LIMIT_OFF=1` (all virtual customers share one IP) and `NODE_ENV=test` (silent logger; `ACCOUNT_CACHE_TTL_MS` is left at its production default). Staff log in through the real endpoints. 40 confirmed orders are placed first so the kitchen board is not empty.

| Scenario | Load | Gated on p95 |
|---|---|---|
| **baseline** | one request at a time, nobody else (40 orders; 40 of each read) | yes |
| **realistic** | 30 tables, each on its own connection with its own table token: one new order (1 to 4 lines, random variants, fresh `clientOrderId`) every 6 s and the status screen polling in between = 5 orders/s, over 100x what a busy 30-table pilot sees (about 0.03/s). In parallel: waiter order list, waiter inbox (`status=placed`), kitchen board, cashier open tables, public QR entry + menu (5 req/s each), and a kitchen socket measuring order to screen latency | yes |
| **duplicates** | 30 tables, 4 connections each firing together every second with the same `clientOrderId` for 3 s (a double tap or a flaky connection, 110 req/s). Exactly one order per id must exist | latency informational |
| **lifecycle** | every order so far: confirm (waiter), preparing, ready (kitchen), served (waiter) with 10 parallel clients, then `bill` of 30 sessions and 30 cash `payment`s with 10 parallel cashiers. Afterwards an old QR token of a paid table must be refused (401) | yes |
| **stress** | closed loop, no think time: 30 tables ordering back to back for 30 s while five unthrottled reads run and a waiter creates confirmed orders to time the kitchen socket | latency informational |

The informational scenarios are far beyond any pilot (a closed loop saturates by design, so its p95 measures queue length, not speed). They still fail the run on any 5xx, connection error, unexpected status or database assertion.

After the run the script asserts in the database: order numbers per Dhaka day are unique, consecutive from 1 and equal the counter; clientOrderIds are distinct; the number of orders equals the number of `201` answers (plus the few requests in flight when a timed run ended); every order total equals `computeTotals()` of its lines at the rates snapshotted on the order, and every line price equals menu price + variant delta; every paid order is in exactly one payment, payment amounts equal the sum of their orders, `order.paymentId` points back; no table has two open sessions; every session lists exactly the orders that point at it; no unpaid order sits in a closed session.

## Numbers from this machine (2026-12-20)

Hardware: MacBook, Intel Core i5-5257U 2.7 GHz (2 cores / 4 threads), 8 GB RAM, macOS 12, Node 24.13.1, MongoDB 7.0.14 (WiredTiger, data dir on the laptop SSD). The load generator, the API and mongod all ran on the same two cores, while other work (editor, a browser test run, other test suites) was also using the machine.

Run of 2026-12-21 00:00 Dhaka time (load average 2.0 at the start; `npm run perf -- --wait-idle`), **PASSED**. Latencies in milliseconds as the client measured them (request written to response complete), every response counted, p95 computed exactly (not from a histogram).

| Scenario / request | n | req/s | p50 | p95 | p99 | budget p95 | verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| baseline: place order (QR) | 40 | 13 | 49 | **85** | 194 | 500 | ok |
| baseline: waiter orders / inbox / kitchen board / cashier tables / QR entry + menu | 40 each | 40 | 6 to 9 | **7 to 19** | 8 to 30 | 300 | ok |
| realistic: place order (QR, 30 tables, 5 orders/s) | 150 | 4 | 63 | **215** | 236 | 500 | ok |
| realistic: customer checks own order | 750 | 21 | 7 | **60** | 74 | 300 | ok |
| realistic: waiter orders / inbox / kitchen board / cashier tables / QR entry + menu (5 req/s each) | 150 each | 4 | 33 to 49 | **49 to 77** | 58 to 91 | 300 | ok |
| realistic: order to kitchen screen (socket) | 62 | - | 52 | **177** | 220 | 2000 | ok |
| lifecycle: confirm (waiter) | 371 | 184 | 40 | **56** | 64 | 500 | ok |
| lifecycle: preparing / ready / served | 473 each | 230 | 28 to 30 | **44 to 67** | 50 to 179 | 500 | ok |
| lifecycle: bill (30 tables) | 30 | 29 | 63 | **114** | 116 | 500 | ok |
| lifecycle: cash payment (30 tables, about 16 orders each) | 30 | 29 | 132 | **180** | 196 | 500 | ok |
| duplicates: place order, same id re-sent (110 req/s) | 1452 | 110 | 261 | 1427 | 1830 | 500 | informational; 139 created (201), 1313 replayed (200), 0 other |
| stress: place order, closed loop, 30 tables | 312 | 10 | 2635 | 4092 | 4551 | 500 | informational (queue length: 30 clients / 10 orders/s) |
| stress: five reads, closed loop | 520 to 950 each | 17 to 30 | 28 to 50 | 55 to 105 | 121 to 207 | 300 | ok |
| stress: order to kitchen screen (socket) | 12 | - | 2541 | 4058 | 4058 | 2000 | informational |

No 5xx, no connection error, no unexpected status in any scenario. 817 of 822 transactions committed; the 5 aborted are the designed rollbacks of duplicate orders racing in the duplicate storm. API process CPU per request: 3.6 ms (lifecycle), 5.8 (duplicates), 7.5 (stress), 8.2 (realistic: reads of 50 orders), 19 (baseline: includes the cold start).

Database assertions after the run (827 orders, 473 paid, 30 payments, 60 sessions): all 14 passed, i.e. order numbers 1..827 with no gap or repeat and equal to the counter, 715 `201` answers all present and nothing extra beyond requests still in flight when a timed run ended, 0 wrong totals or line prices, every paid order in exactly one payment, no table with two open sessions, no order stranded in a closed session.

**Spread between runs.** Earlier runs on the same machine, with the browser tests running at the same time (load average 4 to 10), gave realistic place-order p95 of 420 to 1500 ms and, when load was heaviest, a single run with seconds. The same machine at a load average of 2 gave 215 to 282 ms. The budget is met when the machine is quiet; the margin is not large enough to survive a busy laptop, so run it with `--wait-idle` and compare runs only at a similar load average (stored in `last-run.json`).

**Bursts.** If all 30 tables press "place order" in the same second, the 30 orders are served one after the other: p95 of about 1 s for that burst (measured while the arrivals of the scenario were still synchronised; wait in the queue p95 1.9 s, transaction time p50 26 ms, p95 162 ms, max 566 ms). A burst this size is not expected at a pilot, but it is the number to watch if a restaurant ever sends all tables an announcement.

## Reading the numbers: this is not production

- A laptop with the load generator, the API and an in-memory-style MongoDB on the same two cores is a **pessimistic and noisy** setup for CPU and an **optimistic** one for the network (loopback, no TLS, no proxy). Production has Atlas on its own hardware with SSDs and a network hop (add 5 to 30 ms per database round trip), Nginx in front and pino writing JSON per request (silent here).
- The numbers move with whatever else the machine is doing. The same scenario gave a realistic place-order p95 anywhere between a few hundred milliseconds and several seconds when the browser tests ran at the same time, which is why the script prints the load average and can wait for a quiet machine (`--wait-idle`). Compare runs only at a similar load average (recorded in `last-run.json`). The API process CPU per request (printed per scenario) does not depend on other load and is the better figure to track over time.
- A transaction commit waits for the journal flush; that fsync (10 to 20 ms here) is most of the time of an order and is a property of the disk, not of the code.
- Not covered: Lighthouse CI budgets (LCP, CLS, bundle) need `@lhci/cli` and a Chrome run and are not part of this job; the bundle size is already gated by `npm run check:bundle` in the frontend.

## What the first run found and what was changed

The first runs with 30 tables ordering together were far over budget (isolated measurement: place order p95 3.8 s; lifecycle and socket latencies of seconds from the backlog). Cause: every order of a restaurant increments **one counter document** inside its transaction (`models/Counter.js`), and MongoDB aborts a second transaction that touches a document an uncommitted one changed. The driver retried immediately, so 30 simultaneous orders produced a retry storm (measured in isolation, 30 tables in a closed loop: 300 orders caused 1677 transaction attempts, 1377 of them aborted).

Fix (`src/utils/keyedQueue.js`, used in `src/modules/orders/createOrder.js`): the order transactions of one restaurant are queued inside the API process, so they no longer collide with each other (same 300 orders: 300 attempts, 0 aborted, p95 1.2 s in a closed loop of 30 clients instead of 3.8 s). Order numbers stay consecutive because the increment still rolls back together with the order. Inside the queue a request first looks its `clientOrderId` up again, so a duplicate that waited for its twin is answered without opening a transaction. Several API processes (PM2 cluster) still conflict with each other on the counter; the driver's transaction retry absorbs that, and the unique `clientOrderId` index still catches a cross-process duplicate (tested in `tests/races.test.js`).

Findings that are not fixed:

- **Order creation is serialized per restaurant.** Capacity is about 30 orders/s on this machine with nothing else running and about 11 orders/s next to a heavy read load (stress scenario). That is two to three orders of magnitude above a pilot, but it is a ceiling: more throughput would need a counter without a hot document (for example per-table or per-hour blocks), which gives up gap-free numbers and is a product decision.
- **No index change was needed.** Nothing in the timings points at a missing index: the order list, inbox and kitchen board stay at 50 to 105 ms p95 with about 800 orders and 30 open sessions in the database (no `explain()` was run in this job; `§8.2` asks for one in the tests for the orders list).
- A payment settling a table's whole evening (about 16 orders) takes 130 to 230 ms p95 with 10 cashiers at once; inside the write budget. With 30 cashiers paying at the same moment it was 1.4 s p95 on a busy machine, which no pilot will see.
- Every request costs 4 to 9 ms of API CPU (no single hot spot in a V8 profile: Mongoose document hydration, BSON and the driver dominate). That bounds one API process to roughly 100 to 200 requests per second per core, plenty for a pilot.
