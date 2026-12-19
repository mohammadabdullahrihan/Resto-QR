// Error reporting seam (P3-23). Everything that should be reported already goes through captureException
// (ErrorBoundary, screens), so wiring Sentry changes nothing else.
//
//  - Sentry is loaded with a dynamic import, only in a production build and only when VITE_SENTRY_DSN is set,
//    so it never touches the entry bundle. Errors raised while it loads are queued, not lost.
//  - Nothing leaves the browser unscrubbed: lib/scrub.js (loaded with Sentry) drops request data, cookies, breadcrumbs,
//    the user and URLs (the QR token is in the page address) and redacts emails, phones, JWTs, bearer tokens and secrets.
//  - The release tag comes from VITE_RELEASE.

let sink = null;
const pending = [];
const MAX_PENDING = 20;

export const setMonitoringSink = (fn) => {
  sink = fn;
  if (fn) while (pending.length) fn(...pending.shift());
};

export function captureException(err, context) {
  if (sink) sink(err, context);
  else if (loading) {
    if (pending.length < MAX_PENDING) pending.push([err, context]);
  } else if (import.meta.env.DEV) console.error(err, context);
}

// ---- Sentry (lazy) ------------------------------------------------------------------------------------------------

let loading = false;
let started = false;

/**
 * Start reporting. No-op (and nothing is downloaded) unless this is a production build with a DSN.
 * `opts` exists for tests: { dsn, prod, release, loader }.
 */
export async function initMonitoring(opts = {}) {
  const dsn = opts.dsn ?? import.meta.env.VITE_SENTRY_DSN;
  const prod = opts.prod ?? import.meta.env.PROD;
  if (started || !prod || !dsn) return false;
  started = true;
  loading = true;
  try {
    const [Sentry, { scrubEvent, scrubValue }] = await Promise.all([(opts.loader ?? (() => import('@sentry/react')))(), import('./scrub.js')]);
    Sentry.init({
      dsn,
      release: opts.release ?? import.meta.env.VITE_RELEASE,
      environment: import.meta.env.MODE,
      sendDefaultPii: false,
      maxValueLength: 500,
      beforeSend: scrubEvent,
      beforeBreadcrumb: () => null,
      // No performance tracing, session replay or breadcrumb recording: errors only.
      integrations: (defaults) => defaults.filter((i) => !['Breadcrumbs', 'HttpContext', 'BrowserSession'].includes(i.name)),
    });
    setMonitoringSink((err, context) => Sentry.captureException(err, context ? { extra: scrubValue(context) } : undefined));
    return true;
  } catch {
    started = false; // reporting is best-effort: a blocked chunk (ad blocker, offline) must never break the app
    return false;
  } finally {
    loading = false;
  }
}

/** Test helper: forget module state. */
export function resetMonitoringForTests() {
  sink = null;
  started = false;
  loading = false;
  pending.length = 0;
}

// Runtime services that must start with the app but cost the entry bundle nothing: error reporting, and the PWA
// worker/install/chunk-recovery handlers. Production builds only.
if (typeof window !== 'undefined' && import.meta.env.PROD) {
  initMonitoring();
  import('./pwa.js').then((m) => m.initPwa()).catch(() => {});
}
