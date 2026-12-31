import { useSyncExternalStore } from 'react';

// Theme = stored preference ('light' | 'dark' | 'system'), else the system setting. The attribute
// is set before first paint by public/theme-init.js; this module keeps it in step afterwards.
const KEY = 'theme';
const PREFS = ['light', 'dark', 'system'];
const listeners = new Set();
let forced = null; // a surface (the kitchen board) can pin a theme without touching the saved preference

// A guest who scans a table QR (/r/...) has not chosen anything: they get the light menu even when their phone is in dark mode
// (owner, D106: it opened black and looked wrong). A saved choice still wins, and staff screens keep following the system.
const isGuestPage = () => typeof location !== 'undefined' && String(location.pathname ?? '').startsWith('/r/');

export const getThemePref = () => {
  const saved = localStorage.getItem(KEY);
  return PREFS.includes(saved) ? saved : isGuestPage() ? 'light' : 'system';
};

const systemDark = () => window.matchMedia?.('(prefers-color-scheme: dark)').matches === true;
export const resolveTheme = (pref = getThemePref()) => forced ?? (pref === 'system' ? (systemDark() ? 'dark' : 'light') : pref);

function apply() {
  const theme = resolveTheme();
  document.documentElement.setAttribute('data-theme', theme);
  // The browser chrome follows the page background.
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
  listeners.forEach((l) => l());
}

export function setThemePref(pref) {
  if (!PREFS.includes(pref)) return;
  localStorage.setItem(KEY, pref);
  apply();
}

/** Pin a theme while a surface is mounted (KDS is always dark). Returns the release function. */
export function forceTheme(theme) {
  forced = theme;
  apply();
  return () => {
    forced = null;
    apply();
  };
}

let started = false;
export function initTheme() {
  if (started) return;
  started = true;
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => getThemePref() === 'system' && apply());
  apply();
}

const subscribe = (cb) => (listeners.add(cb), () => listeners.delete(cb));
export const useThemePref = () => useSyncExternalStore(subscribe, getThemePref);
export const useResolvedTheme = () => useSyncExternalStore(subscribe, () => resolveTheme());
