// Email-link (passwordless) sign-in through Firebase Authentication (D55). Same rules as lib/googleAuth.js: the SDK is loaded
// only when this is used, it keeps nothing, and we sign out of Firebase as soon as we hold the ID token. The only thing kept in
// the browser is the address (and, for a sign-up, the restaurant name and code) so the link can be finished on this device:
// never a token.
import { firebaseAuth } from './googleAuth.js';

const KEY = 'restoqr.emailLink';

export function pendingEmailLink() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return v && typeof v.email === 'string' ? v : null;
  } catch {
    return null;
  }
}

export function clearEmailLink() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* private mode: nothing to clear */
  }
}

const fail = (code) => Object.assign(new Error(code), { code });

function mapFirebaseError(err) {
  switch (err?.code) {
    case 'auth/network-request-failed':
      return fail('NETWORK');
    case 'auth/invalid-action-code':
    case 'auth/expired-action-code':
      return fail('EMAIL_LINK_EXPIRED');
    case 'auth/invalid-email':
      return fail('EMAIL_LINK_MISMATCH');
    case 'auth/too-many-requests':
      return fail('RATE_LIMITED');
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
    case 'auth/operation-not-allowed':
      return fail('EMAIL_LINK_OFF');
    default:
      return fail('EMAIL_LINK_FAILED');
  }
}

/** Ask Firebase to mail a one-time link to `/auth/email`. `extra` is the restaurant name and code of a sign-up. */
export async function sendEmailLink({ email, mode, extra = {} }) {
  const { auth, authApi } = await firebaseAuth();
  try {
    await authApi.sendSignInLinkToEmail(auth, email, { url: `${window.location.origin}/auth/email`, handleCodeInApp: true });
  } catch (err) {
    throw mapFirebaseError(err);
  }
  try {
    localStorage.setItem(KEY, JSON.stringify({ email, mode, ...extra }));
  } catch {
    /* private mode: the link then asks for the address again */
  }
}

/** Is the page's address a Firebase sign-in link? */
export async function isEmailLink() {
  const { auth, authApi } = await firebaseAuth();
  return authApi.isSignInWithEmailLink(auth, window.location.href);
}

/** Finish the link and resolve to a Firebase ID token. */
export async function emailLinkIdToken(email) {
  const { auth, authApi } = await firebaseAuth();
  try {
    const credential = await authApi.signInWithEmailLink(auth, email, window.location.href);
    const token = await credential.user.getIdToken();
    await authApi.signOut(auth).catch(() => {});
    return token;
  } catch (err) {
    throw mapFirebaseError(err);
  }
}
