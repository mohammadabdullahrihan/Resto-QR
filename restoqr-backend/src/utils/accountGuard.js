import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { Restaurant } from '../models/Restaurant.js';
import { runUnscoped } from './tenantContext.js';

// Access tokens live 15 minutes, but suspending a restaurant or deactivating a user must bite
// NOW. Every authenticated request re-checks the account; a short TTL cache keeps that from being
// a database hit per request. Writers call invalidate*() so changes apply instantly in-process.
// (Single API instance in the MVP; with several instances the worst case is one TTL of delay.)
const users = new Map();
const restaurants = new Map();

const fresh = (entry) => entry && Date.now() - entry.at < env.ACCOUNT_CACHE_TTL_MS;

export const invalidateUser = (id) => users.delete(String(id));
export const invalidateRestaurant = (id) => restaurants.delete(String(id));
export function clearAccountCache() {
  users.clear();
  restaurants.clear();
}

async function userActive(id) {
  const hit = users.get(id);
  if (fresh(hit)) return hit.value;
  const u = await runUnscoped(() => User.findById(id).select('isActive'));
  const value = !!u && u.isActive;
  users.set(id, { value, at: Date.now() });
  return value;
}

async function restaurantStatus(id) {
  const hit = restaurants.get(id);
  if (fresh(hit)) return hit.value;
  const r = await runUnscoped(() => Restaurant.findById(id).select('subscriptionStatus'));
  const value = r ? r.subscriptionStatus : null;
  restaurants.set(id, { value, at: Date.now() });
  return value;
}

/** @returns {'ok'|'user_inactive'|'restaurant_missing'|'restaurant_suspended'} */
export async function checkAccount(userId, restaurantId) {
  if (!(await userActive(String(userId)))) return 'user_inactive';
  if (restaurantId) {
    const status = await restaurantStatus(String(restaurantId));
    if (status === null) return 'restaurant_missing';
    if (status === 'suspended') return 'restaurant_suspended';
  }
  return 'ok';
}
