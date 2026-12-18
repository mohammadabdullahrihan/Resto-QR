import { AsyncLocalStorage } from 'node:async_hooks';

// Holds the restaurantId for the current request. The tenant Mongoose plugin reads it so a
// query can never run without a restaurant filter. restaurantId always comes from the verified
// JWT (or the resolved QR token), never from the request body or URL.
const storage = new AsyncLocalStorage();

// Mongoose queries/aggregates are lazy: `() => User.find()` returns an unexecuted query that
// would otherwise run after the context has ended. Execute those inside the context.
function run(store, fn) {
  return storage.run(store, () => {
    const result = fn();
    return result && typeof result.exec === 'function' ? result.exec() : result;
  });
}

export const runWithTenant = (restaurantId, fn) => run({ restaurantId: String(restaurantId) }, fn);

// Escape hatch for cross-tenant work (login lookups, super admin, scripts, jobs).
export const runUnscoped = (fn) => run({ unscoped: true }, fn);

export const getTenantId = () => storage.getStore()?.restaurantId ?? null;
export const isUnscoped = () => storage.getStore()?.unscoped === true;
