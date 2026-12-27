import { create } from 'zustand';
import i18n, { loadAreas } from '../i18n/index.js';
import { useToastStore } from '../components/ui/toastStore.js';
import { captureException } from './monitoring.js';

// PWA runtime (P3-22): service-worker registration with a "new version" prompt, and the staff install prompt.
//  - Caching rules live in vite.config.js (workbox): app shell precache, menu-json SWR, Cloudinary images.
//  - Registration goes through vite-plugin-pwa's helper, imported dynamically so it costs the entry nothing
//    and only in production builds (no service worker in dev or tests).
//  - registerType is 'prompt': a new worker waits and is applied (a) by the user choosing "Update" in the toast, or
//    (b) by itself at a SAFE moment (applyWhenSafe below), so nobody is reloaded in the middle of typing an order.
// Nothing here stores anything secret. Strings live in the lazily loaded "auth" area (auth.pwa.*).

const DISMISS_KEY = 'pwaInstallDismissedAt'; // a timestamp, not a secret
const DISMISS_MS = 14 * 86_400_000;
// A deploy should reach an open app within minutes, not "whenever it next reloads": look for a new version every 5 minutes while the tab is
// in view, and straight away when the tab comes back to the front or the phone comes back online. The check is one tiny request for sw.js
// (served no-cache, so the server answers "unchanged" cheaply); never more often than every 30 s, never while hidden or offline.
const UPDATE_CHECK_MS = 5 * 60_000;
const UPDATE_MIN_GAP_MS = 30_000;
const PERSISTENT_MS = 2_000_000_000; // toasts auto-dismiss; this one should stay until the user decides

/** Install state: the browser's `beforeinstallprompt` event (Chromium/Android/desktop; iOS has none). */
export const usePwaStore = create(() => ({
  installEvent: null,
  installed: false,
  updateReady: false,
  dismissedAt: Number(localStorage.getItem(DISMISS_KEY)) || 0,
}));

/** True when the browser offered installation, the app is not installed and the user has not just said no. */
export const canInstall = (s = usePwaStore.getState(), now = Date.now()) => Boolean(s.installEvent) && !s.installed && now - s.dismissedAt >= DISMISS_MS;

const remember = () => {
  const at = Date.now();
  localStorage.setItem(DISMISS_KEY, String(at));
  usePwaStore.setState({ dismissedAt: at });
};

/** Show the browser's install dialog. Resolves to 'accepted' | 'dismissed' | 'unavailable'. */
export async function promptInstall() {
  const { installEvent } = usePwaStore.getState();
  if (!installEvent) return 'unavailable';
  usePwaStore.setState({ installEvent: null }); // the event can be used once
  try {
    await installEvent.prompt();
    const { outcome } = await installEvent.userChoice;
    if (outcome === 'dismissed') remember();
    return outcome;
  } catch (err) {
    captureException(err, { where: 'pwa.install' });
    return 'unavailable';
  }
}

/** "Not now": hide the install hint for two weeks. */
export const dismissInstall = remember;

// ---- applying a waiting update by itself, only when that cannot cost anyone work ----
// Safe = the tab is hidden, OR the person has not touched the page for 20 s while no field has focus and no dialog is open.
// A cart (localStorage), the offline outbox (Dexie) and the session (cookie) all survive a reload; text typed into a form does not.
// The waiter, kitchen and cashier boards (/staff) never reload on their own: a tablet that reloads in the night loses its alert-sound
// permission until someone taps it, so there the toast stays and a person decides.
const IDLE_MS = 20_000;
let lastTouch = Date.now();
if (typeof window !== 'undefined') {
  for (const type of ['pointerdown', 'keydown', 'touchstart', 'wheel', 'input']) window.addEventListener(type, () => (lastTouch = Date.now()), { passive: true, capture: true });
}
const busy = () => {
  const a = document.activeElement;
  return Boolean(a && (['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) || a.isContentEditable)) || Boolean(document.querySelector('dialog[open], [role="dialog"]'));
};
const staffBoard = () => window.location.pathname.startsWith('/staff');
export const safeToReload = (now = Date.now()) => !staffBoard() && (document.visibilityState === 'hidden' || (!busy() && now - lastTouch >= IDLE_MS));

function applyWhenSafe(applyUpdate) {
  let done = false;
  const attempt = () => {
    if (done || !safeToReload()) return;
    done = true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', attempt);
    applyUpdate(true); // skip waiting, then reload onto the new version
  };
  const timer = setInterval(attempt, 5_000);
  document.addEventListener('visibilitychange', attempt);
  attempt();
}

async function showUpdatePrompt(applyUpdate) {
  usePwaStore.setState({ updateReady: true });
  applyWhenSafe(applyUpdate);
  await loadAreas('auth').catch(() => {});
  useToastStore.getState().show({
    message: i18n.t('auth.pwa.updateAvailable'),
    tone: 'info',
    duration: PERSISTENT_MS,
    action: { label: i18n.t('auth.pwa.update'), onClick: () => applyUpdate(true) },
  });
}

let started = false;

/** Listen for install events (always) and register the service worker (production builds only). Safe to call twice. */
export function initPwa() {
  if (started || typeof window === 'undefined') return;
  started = true;

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // we show our own, staff-only, prompt
    usePwaStore.setState({ installEvent: e });
  });
  window.addEventListener('appinstalled', () => usePwaStore.setState({ installEvent: null, installed: true }));

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  import('virtual:pwa-register')
    .then(({ registerSW }) => {
      const applyUpdate = registerSW({
        immediate: true,
        onNeedRefresh: () => showUpdatePrompt(applyUpdate),
        onRegisteredSW: (_url, registration) => {
          if (!registration) return;
          let last = Date.now(); // the browser has just checked as part of this page load
          const check = () => {
            const now = Date.now();
            if (!navigator.onLine || document.visibilityState === 'hidden' || now - last < UPDATE_MIN_GAP_MS) return;
            last = now;
            registration.update().catch(() => {});
          };
          setInterval(check, UPDATE_CHECK_MS);
          document.addEventListener('visibilitychange', check); // a tablet woken from sleep, a tab switched back to
          window.addEventListener('online', check);
        },
        onRegisterError: (err) => captureException(err, { where: 'pwa.register' }),
      });
    })
    .catch((err) => captureException(err, { where: 'pwa.import' }));
}

// A lazy chunk that cannot be fetched (phone offline, or a new deploy removed the old file) must not leave a white
// screen: reload once when online (picks up the new version), otherwise show the offline page. A flag in
// sessionStorage prevents reload loops.
const RELOADED = 'chunkReloadedAt';
export function handleChunkLoadError(event) {
  event?.preventDefault?.();
  if (navigator.onLine) {
    const last = Number(sessionStorage.getItem(RELOADED));
    if (last && Date.now() - last < 30_000) return; // already tried: let the error boundary show its card
    sessionStorage.setItem(RELOADED, String(Date.now()));
    window.location.reload();
  } else {
    const from = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.assign(`/offline?from=${from}`);
  }
}

if (typeof window !== 'undefined') window.addEventListener('vite:preloadError', handleChunkLoadError);
