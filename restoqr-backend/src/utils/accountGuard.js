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

async function userState(id) {
  const hit = users.get(id);
  if (fresh(hit)) return hit.value;
  const u = await runUnscoped(() => User.findById(id).select('isActive role'));
  const value = u ? { active: u.isActive, role: u.role } : { active: false, role: null };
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

/**
 * @param {string} role the role claimed by the access token; if it no longer matches the user's
 *   current role (demotion/promotion) the token is stale and must be refreshed.
 * @returns {'ok'|'user_inactive'|'role_changed'|'restaurant_missing'|'restaurant_suspended'}
 */
export async function checkAccount(userId, restaurantId, role) {
  const user = await userState(String(userId));
  if (!user.active) return 'user_inactive';
  if (role && user.role !== role) return 'role_changed';
  if (restaurantId) {
    const status = await restaurantStatus(String(restaurantId));
    if (status === null) return 'restaurant_missing';
    if (status === 'suspended') return 'restaurant_suspended';
  }
  return 'ok';
}
