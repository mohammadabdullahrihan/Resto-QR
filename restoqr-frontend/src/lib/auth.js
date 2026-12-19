import { publicApi, refreshSession } from './api.js';
import { useAuthStore } from '../stores/authStore.js';
import { queryClient } from './queryClient.js';

const post = (path, body) => publicApi(path, { method: 'POST', body });

// api() refreshes and retries on ANY 401, which is wrong for endpoints that answer 401 for a business reason
// (wrong current password, wrong 2FA code): the retry would count as a second strike toward the account lock.
// These calls send the bearer themselves and refresh only when the token itself is rejected.
async function authedPost(path, body) {
  const call = () => publicApi(path, { method: 'POST', body, token: useAuthStore.getState().accessToken });
  try {
    return await call();
  } catch (err) {
    if (err?.code !== 'UNAUTHORIZED' && err?.code !== 'TOKEN_INVALID') throw err;
    try {
      await refreshSession();
    } catch (refreshErr) {
      if (refreshErr?.code !== 'NETWORK') useAuthStore.getState().clear();
      throw refreshErr;
    }
    return call();
  }
}

/**
 * Email + password. Resolves to the signed-in user, or, for an account with two-factor on,
 * `{ twoFactorRequired: true, challengeToken }` (no session exists yet: finish with `verifyTwoFactor`).
 */
export async function login(email, password) {
  const session = await post('/auth/login', { email, password });
  if (session.twoFactorRequired) return { twoFactorRequired: true, challengeToken: session.challengeToken };
  useAuthStore.getState().setSession(session);
  return session.user;
}

/** Second step of a two-factor sign-in: the 6-digit code or a recovery code. Resolves to the signed-in user. */
export async function verifyTwoFactor(challengeToken, code) {
  const session = await post('/auth/2fa/verify', { challengeToken, code });
  useAuthStore.getState().setSession(session);
  return session.user;
}

/** Forced (or voluntary) password change. The server answers with a fresh session, which clears `limited: 'password'`. */
export async function changePassword(currentPassword, newPassword) {
  const session = await authedPost('/auth/change-password', { currentPassword, newPassword });
  useAuthStore.getState().setSession(session);
  return session.user;
}

/** Enrolment step 1: `{ secret, otpauthUri }`, shown once. Nothing is stored on the client. */
export const startTwoFactorEnrolment = () => authedPost('/auth/2fa/enroll');

/** Enrolment step 2: the first valid code turns two-factor on. Resolves to the one-time recovery codes. */
export async function activateTwoFactor(code) {
  const session = await authedPost('/auth/2fa/activate', { code });
  useAuthStore.getState().setSession(session);
  useAuthStore.getState().setLimited(null); // the new session is a full one
  return session.recoveryCodes ?? [];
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
