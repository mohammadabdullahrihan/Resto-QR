import { publicApi, refreshSession } from './api.js';
import { useAuthStore } from '../stores/authStore.js';
import { queryClient } from './queryClient.js';

const post = (path, body) => publicApi(path, { method: 'POST', body });

export async function login(email, password) {
  const session = await post('/auth/login', { email, password });
  useAuthStore.getState().setSession(session);
  return session.user;
}

export async function pinLogin(restaurantSlug, pin) {
  const session = await post('/auth/pin-login', { restaurantSlug, pin });
  useAuthStore.getState().setSession(session);
  return session.user;
}

export async function logout() {
  await post('/auth/logout').catch(() => {});
  useAuthStore.getState().clear();
  queryClient.clear(); // nothing from this user's session may be shown to the next one
  // Loaded on demand so socket.io and Dexie stay out of the customer bundle. Cached menu and queued
  // work belong to one restaurant, so both are cleared on logout (04 §5.9).
  const [{ disconnectSocket }, { db }] = await Promise.all([import('./socket.js'), import('./offlineDb.js')]);
  disconnectSocket();
  await Promise.all([db.menuCache.clear(), db.outbox.clear()]).catch(() => {});
}

/** Called once on startup: restore the session from the refresh cookie, if there is one. */
export async function bootstrapSession() {
  try {
    await refreshSession();
  } catch {
    // No cookie / expired / revoked, or no network on a cold start: either way there is no session to restore.
    useAuthStore.getState().clear();
  }
}

// Where each role lands after sign-in.
export const HOME_BY_ROLE = {
  waiter: '/staff/waiter',
  kitchen: '/staff/kitchen',
  cashier: '/staff/cashier',
  manager: '/admin',
  owner: '/admin',
  superadmin: '/super',
};
