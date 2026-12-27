// Google sign-in through Firebase Authentication (D54). The Firebase web SDK is loaded only when someone presses the button
// (dynamic import), so it is in no first-load bundle. The web config comes from the API (GET /auth/google/config), so it lives
// only in the backend .env. The SDK keeps nothing: in-memory persistence, and we sign out of Firebase as soon as we hold the ID
// token (our own session is the API's refresh cookie plus an in-memory access token, as for every other login).
import { publicApi } from './api.js';

let configPromise;
/** `{ enabled, firebase, turnstileSiteKey }`; fetched once. A failed fetch is not remembered, so the next visit tries again. */
export function googleConfig() {
  configPromise ??= publicApi('/auth/google/config').catch((err) => {
    configPromise = undefined;
    throw err;
  });
  return configPromise;
}

let authPromise;
export async function firebaseAuth() {
  authPromise ??= (async () => {
    const config = await googleConfig();
    if (!config.enabled) throw Object.assign(new Error('Google sign-in is off'), { code: 'GOOGLE_DISABLED' });
    const [{ initializeApp, getApps }, authApi] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
    const { apiKey, authDomain, projectId, appId } = config.firebase;
    const app = getApps()[0] ?? initializeApp({ apiKey, authDomain, projectId, ...(appId && { appId }) });
    const auth = authApi.initializeAuth(app, { persistence: authApi.inMemoryPersistence, popupRedirectResolver: authApi.browserPopupRedirectResolver });
    return { auth, authApi };
  })().catch((err) => {
    authPromise = undefined;
    throw err;
  });
  return authPromise;
}

const CANCELLED = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled']);

/** Open the Google popup and resolve to a Firebase ID token. Rejects with `GOOGLE_CANCELLED` (silent), `GOOGLE_POPUP_BLOCKED` or `NETWORK`. */
export async function googleIdToken() {
  const { auth, authApi } = await firebaseAuth();
  const provider = new authApi.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const credential = await authApi.signInWithPopup(auth, provider);
    const token = await credential.user.getIdToken();
    await authApi.signOut(auth).catch(() => {});
    return token;
  } catch (err) {
    const code = err?.code;
    if (CANCELLED.has(code)) throw Object.assign(new Error('cancelled'), { code: 'GOOGLE_CANCELLED' });
    if (code === 'auth/popup-blocked') throw Object.assign(new Error('popup blocked'), { code: 'GOOGLE_POPUP_BLOCKED' });
    if (code === 'auth/network-request-failed') throw Object.assign(new Error('network'), { code: 'NETWORK' });
    throw Object.assign(new Error('google failed'), { code: 'GOOGLE_TOKEN_INVALID' });
  }
}
