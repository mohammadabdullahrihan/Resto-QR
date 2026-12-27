import { endSessionEpoch, publicApi, refreshSession } from './api.js';
import { useAuthStore } from '../stores/authStore.js';
import { wipeLocalState } from './wipe.js';

const LOGOUT_PENDING = 'rq.logoutPending';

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
      if (refreshErr?.code !== 'NETWORK') {
        useAuthStore.getState().clear();
        wipeLocalState();
      }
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

/** Google sign-in (D54): a Firebase ID token and, when Turnstile is on, its token. Resolves to the signed-in user. */
export async function loginWithGoogle(idToken, captchaToken) {
  const session = await post('/auth/google', { idToken, ...(captchaToken && { captchaToken }) });
  useAuthStore.getState().setSession(session);
  return session.user;
}

/** Open a restaurant from a Google account (D54). The new owner is signed in at once. */
export async function registerWithGoogle({ idToken, captchaToken, restaurantName, restaurantSlug }) {
  const session = await post('/auth/google/register', {
    idToken,
    restaurantName,
    ...(captchaToken && { captchaToken }),
    ...(restaurantSlug && { restaurantSlug }),
  });
  useAuthStore.getState().setSession(session);
  return session.user;
}

export async function pinLogin(restaurantSlug, pin) {
  const session = await post('/auth/pin-login', { restaurantSlug, pin });
  useAuthStore.getState().setSession(session);
  return session.user;
}

/**
 * How many queued/failed offline rows would be lost by signing out. Tries to send them first when online, so the
 * normal answer is 0. Loaded on demand: Dexie stays out of the customer bundle.
 */
export async function unsentWork() {
  try {
    const [{ db }, { flush }] = await Promise.all([import('./offlineDb.js'), import('./syncQueue.js')]);
    if (navigator.onLine) await flush().catch(() => {});
    return await db.outbox.count();
  } catch {
    return 0;
  }
}

export async function logout() {
  endSessionEpoch();
  // The refresh cookie is httpOnly, so only the server can end it. If we are offline the logout is remembered and
  // retried (next start / when back online): until then the cookie must not bring the previous user back.
  try {
    await post('/auth/logout');
    localStorage.removeItem(LOGOUT_PENDING);
  } catch {
    localStorage.setItem(LOGOUT_PENDING, '1'); // a flag, not a secret
  }
  useAuthStore.getState().clear();
  await wipeLocalState({ outbox: true });
}

/** Retry a logout that could not reach the server. True when nothing is pending any more. */
export async function flushPendingLogout() {
  if (!localStorage.getItem(LOGOUT_PENDING)) return true;
  try {
    await post('/auth/logout');
    localStorage.removeItem(LOGOUT_PENDING);
    return true;
  } catch {
    return false;
  }
}

/** Called once on startup: restore the session from the refresh cookie, if there is one. */
export async function bootstrapSession() {
  if (!(await flushPendingLogout())) {
    // The previous user signed out while offline and the server still has their session: do not resurrect it.
    useAuthStore.getState().clear();
    window.addEventListener('online', () => flushPendingLogout(), { once: true });
    return;
  }
  try {
    await refreshSession();
  } catch {
    // No cookie / expired / revoked, or no network on a cold start: either way there is no session to restore.
    useAuthStore.getState().clear();
  }
}

export { HOME_BY_ROLE } from './nav.js'; // moved to nav.js so the entry bundle does not need all of auth.js
