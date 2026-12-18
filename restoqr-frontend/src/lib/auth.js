import { publicApi, refreshSession } from './api.js';
import { useAuthStore } from '../stores/authStore.js';
import { disconnectSocket } from './socket.js';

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
  disconnectSocket();
  useAuthStore.getState().clear();
}

/** Called once on startup: restore the session from the refresh cookie, if there is one. */
export async function bootstrapSession() {
  try {
    await refreshSession();
  } catch {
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
