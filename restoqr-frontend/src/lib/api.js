import { useAuthStore } from '../stores/authStore.js';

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

function send(path, { method = 'GET', body, token, signal } = {}) {
  return fetch(BASE + path, {
    method,
    credentials: 'include', // refresh token lives in an httpOnly cookie
    signal,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

// One in-flight refresh shared by all callers, so parallel 401s trigger a single rotation
// (refresh tokens are single-use; two simultaneous refreshes would look like token theft).
let refreshing = null;
export function refreshSession() {
  refreshing ??= send('/auth/refresh', { method: 'POST' })
    .then(parse)
    .then((data) => {
      useAuthStore.getState().setSession(data);
      return data;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Authenticated request. On 401 it refreshes once and retries; if that fails the user is signed out. */
export async function api(path, options = {}) {
  const store = useAuthStore.getState();
  let res = await send(path, { ...options, token: store.accessToken });
  if (res.status === 401 && store.accessToken) {
    try {
      const { accessToken } = await refreshSession();
      res = await send(path, { ...options, token: accessToken });
    } catch {
      useAuthStore.getState().clear();
    }
  }
  return parse(res);
}

/** Unauthenticated request (login, public customer endpoints). */
export const publicApi = (path, options = {}) => send(path, options).then(parse);
