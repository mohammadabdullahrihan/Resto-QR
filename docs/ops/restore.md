# Backup and restore drill (P4-21)

Production data lives in MongoDB Atlas. This is the written procedure; **run the drill once before the pilot and put the date at the bottom**. A backup nobody has restored is not a backup.

## What is protected
- Atlas **continuous backup / scheduled snapshots** on the production cluster (turn on in the Atlas UI: Cluster → Backup). Pilot minimum: a snapshot every 6 hours kept 7 days, plus point-in-time recovery if the plan allows it.
- Cloudinary holds the images (not in Atlas). They are not covered by this drill; menu items keep their Cloudinary `publicId`, so images survive a database restore.
- Secrets (`.env`) are not in the database: keep them in the host's secret store and in the owner's password manager.

## Drill (about 30 minutes)
1. In Atlas open the production cluster → **Backup** → pick the latest snapshot (or a point in time).
2. **Restore into a separate scratch cluster** (never over production): create a small free/shared cluster named `restoqr-restore-test`, choose it as the restore target.
3. Wait for the restore to finish, then create a database user for the scratch cluster and copy its connection string.
4. Check the data from your laptop, with the scratch URI only:
   ```
   cd restoqr-backend
   MONGODB_URI="<scratch uri>" npm run db:check        # connection + transaction support
   MONGODB_URI="<scratch uri>" npm run db:indexes -- --dry   # every index from the models exists, nothing unexpected
   ```
   Then in Atlas Data Explorer (or `mongosh`) compare counts with production: `restaurants`, `users`, `orders`, `payments`, `refunds`, `auditlogs` should match the snapshot time within a few documents.
5. Spot-check integrity:
   - pick one paid order: its `paymentId` exists in `payments`, and the payment's `orderIds` contain it;
   - the sum of `payments.amount` minus approved `refunds.amount` for one day equals the report for that day (`GET /reports/sales`, run the backend against the scratch URI).
6. Delete the scratch cluster. Record the result below.

## If production data is really lost
1. Put the API in maintenance (stop the process or return 503 at the proxy) so nobody writes to a half-restored database.
2. Restore the chosen snapshot **into the production cluster** (Atlas asks for confirmation; this replaces the data).
3. Run `npm run db:indexes` against it, start the API, run `npm run db:check`.
4. Tell the restaurants which time window of orders may be missing (anything after the snapshot). Waiters' devices may still hold unsent orders in their outbox: let them reconnect and sync before they log out.
5. Refresh tokens issued after the snapshot are gone, so everyone signs in again: that is expected.

## Targets (pilot)
| | |
|---|---|
| RPO (data we can lose) | 6 hours with snapshots, minutes with point-in-time recovery |
| RTO (time to be back) | 1 hour |

## Drill log
| Date | Who | Snapshot used | Result | Notes |
|---|---|---|---|---|
| _not run yet_ | | | | |
