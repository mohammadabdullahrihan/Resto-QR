import { wipeLocalState } from './wipe.js';
import { useAuthStore } from '../stores/authStore.js';
import i18n from '../i18n/index.js';
import { toast } from '../components/ui/toastStore.js';

const BASE = (import.meta.env.VITE_API_BASE || '') + '/api/v1';

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function parse(res) {
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = data?.error;
    throw new ApiError(res.status, e?.code ?? 'HTTP_ERROR', e?.message ?? res.statusText, e?.details);
  }
  return data;
}

// A failed fetch (offline, DNS, server down) is its own error code so screens can queue or explain it.
async function send(path, { method = 'GET', body, token, signal } = {}) {
  return fetch(BASE + path, {
    method,
    credentials: 'include', // refresh token lives in an httpOnly cookie
    signal,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }).catch((err) => {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK', 'Network error');
  });
}

// One in-flight refresh shared by all callers, so parallel 401s trigger a single rotation
// (refresh tokens are single-use; two simultaneous refreshes would look like token theft).
let refreshing = null;
// Bumped on logout: a refresh that was already in flight must not sign the user back in when it lands.
let epoch = 0;
export const endSessionEpoch = () => {
  epoch += 1;
  refreshing = null;
};
export function refreshSession() {
  const started = epoch;
  refreshing ??= send('/auth/refresh', { method: 'POST' })
    .then(parse)
    .then((data) => {
      if (started !== epoch) throw new ApiError(401, 'UNAUTHORIZED', 'Signed out');
      useAuthStore.getState().setSession(data);
      return data;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

// Only these 401s mean "the access token is bad". A wrong approver PIN is also a 401 (INVALID_CREDENTIALS):
// refreshing and resending would submit the PIN twice (two strikes toward its lock) and could sign the cashier out.
const TOKEN_401 = new Set(['UNAUTHORIZED', 'TOKEN_INVALID']);
async function isTokenProblem(res) {
  const body = await res.clone().json().catch(() => null);
  const code = body?.error?.code;
  return !code || TOKEN_401.has(code);
}

/** Authenticated request. On a token 401 it refreshes once and retries; if that fails the user is signed out. */
export async function api(path, options = {}) {
  const store = useAuthStore.getState();
  let res = await send(path, { ...options, token: store.accessToken });
  if (res.status === 401 && store.accessToken && (await isTokenProblem(res))) {
    try {
      const { accessToken } = await refreshSession();
      res = await send(path, { ...options, token: accessToken });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NETWORK') {
        // Offline: keep the user and the screen, fail this call fast. No token is invented.
        useAuthStore.getState().markOffline();
        throw err;
      }
      const hadSession = useAuthStore.getState().status !== 'anonymous';
      useAuthStore.getState().clear();
      if (hadSession) {
        wipeLocalState(); // the next person on this device must not see this user's cached data
        toast.error(i18n.t('app.sessionEnded'));
      }
    }
  }
  const data = await parse(res).catch((err) => {
    // A limited session (temporary password / 2FA missing) can only reach the screen that fixes it.
    if (err.code === 'PASSWORD_CHANGE_REQUIRED') useAuthStore.getState().setLimited('password');
    if (err.code === 'TWO_FACTOR_SETUP_REQUIRED') useAuthStore.getState().setLimited('2fa');
    throw err;
  });
  return data;
}

/** Unauthenticated request (login, public customer endpoints). */
export const publicApi = (path, options = {}) => send(path, options).then(parse);
