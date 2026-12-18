import { create } from 'zustand';

// The access token lives in memory only (never localStorage): an XSS payload cannot read a
// long-lived credential. Page reloads restore the session from the httpOnly refresh cookie.
export const useAuthStore = create((set) => ({
  user: null,
  accessToken: null,
  status: 'loading', // 'loading' | 'authenticated' | 'anonymous'
  setSession: ({ accessToken, user }) => set({ accessToken, user, status: 'authenticated' }),
  clear: () => set({ accessToken: null, user: null, status: 'anonymous' }),
}));
