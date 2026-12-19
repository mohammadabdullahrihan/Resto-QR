import { create } from 'zustand';

// The access token lives in memory only (never localStorage): an XSS payload cannot read a
// long-lived credential. Page reloads restore the session from the httpOnly refresh cookie.
//   status: 'loading' | 'authenticated' | 'authenticated_offline' | 'anonymous'
//   limited: null | 'password' | '2fa'   (a limited session may only resolve that restriction)
export const useAuthStore = create((set) => ({
  user: null,
  accessToken: null,
  status: 'loading',
  limited: null,
  setSession: ({ accessToken, user }) =>
    set((s) => ({ accessToken, user, status: 'authenticated', limited: user.mustChangePassword ? 'password' : s.limited === '2fa' ? '2fa' : null })),
  setLimited: (limited) => set({ limited }),
  // The token could not be refreshed because the network is down: keep the user, never invent a token.
  markOffline: () => set((s) => (s.user ? { status: 'authenticated_offline' } : s)),
  clear: () => set({ accessToken: null, user: null, status: 'anonymous', limited: null }),
}));

export const isSignedIn = (s) => s.status === 'authenticated' || s.status === 'authenticated_offline';
