import * as Sentry from '@sentry/node';
import { env } from './env.js';

// Error reporting (04 §3, §5.12/13): Sentry gets stack traces and a route pattern, never data.
//  - No DSN  => every function here is a no-op.
//  - Nothing leaves the process unscrubbed: `beforeSend` / `beforeBreadcrumb` run `scrubEvent`, which drops
//    request bodies, headers, cookies, query strings and URLs (a table QR token lives in a URL), reduces the
//    user to an id, removes local variables from stack frames, and redacts anything that looks like an
//    email, phone number, JWT, bearer token or database credential in any string.

const SENSITIVE_KEY = /pass(word|wd)?|\bpin\b|pin_?hash|token|secret|authorization|cookie|e-?mail|phone|mobile|totp|otp|hash|credential|jwt|api[-_]?key|recovery|challenge|signature|dsn/i;

const PATTERNS = [
  [/eyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]*/g, '[token]'], // JWTs (access, refresh, table, challenge)
  [/\bBearer\s+[\w.~+/=-]+/gi, 'Bearer [token]'],
  [/(mongodb(?:\+srv)?:\/\/)[^@\s/]+@/gi, '$1[redacted]@'], // connection-string credentials
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]'],
  [/(?<![\d])(?:\+?88)?01[3-9]\d{8}(?![\d])/g, '[phone]'], // Bangladeshi mobile numbers
  [/(\/t\/)[\w-]{16,}/g, '$1[token]'], // table QR token in a public URL (22 base64url chars)
  [/\b[a-f0-9]{32,}\b/gi, '[hex]'], // long hex (hashes, secrets)
];

export const scrubString = (s) => PATTERNS.reduce((out, [re, to]) => out.replace(re, to), s);

const MAX_DEPTH = 6;

/** Deep copy with sensitive keys redacted and every string scrubbed. Never throws. */
export function scrubValue(value, depth = 0) {
  if (typeof value === 'string') return scrubString(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) return '[truncated]';
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE_KEY.test(k) ? '[redacted]' : scrubValue(v, depth + 1);
  return out;
}

/** The only parts of the request that may be reported: method and the route pattern. */
function scrubRequest(request) {
  if (!request) return undefined;
  return { method: request.method };
}

// Local variables can hold anything, so they are dropped; the source lines around a frame are kept but scrubbed.
function scrubFrame({ vars: _vars, ...frame }) {
  for (const k of ['context_line']) if (typeof frame[k] === 'string') frame[k] = scrubString(frame[k]);
  for (const k of ['pre_context', 'post_context']) if (Array.isArray(frame[k])) frame[k] = frame[k].map(scrubString);
  return frame;
}

function scrubException(exception) {
  if (!exception?.values) return exception;
  return {
    ...exception,
    values: exception.values.map((v) => ({
      ...v,
      value: typeof v.value === 'string' ? scrubString(v.value) : v.value,
      ...(v.stacktrace && {
        stacktrace: { ...v.stacktrace, frames: (v.stacktrace.frames ?? []).map(scrubFrame) },
      }),
    })),
  };
}

/** Sentry `beforeSend`: returns the event reduced to what is safe to report. */
export function scrubEvent(event) {
  const out = { ...event };
  out.request = scrubRequest(event.request);
  if (!out.request) delete out.request;
  out.user = event.user?.id ? { id: String(event.user.id) } : undefined; // no email, username, ip_address
  if (!out.user) delete out.user;
  delete out.server_name; // the hostname
  delete out.modules;
  if (typeof out.message === 'string') out.message = scrubString(out.message);
  if (out.logentry?.message) out.logentry = { ...out.logentry, message: scrubString(out.logentry.message), params: undefined };
  if (out.exception) out.exception = scrubException(out.exception);
  if (out.extra) out.extra = scrubValue(out.extra);
  // Trace ids are 32 hex characters by design: keep them (and only them) out of the "looks like a secret" rule.
  if (out.contexts) out.contexts = { ...scrubValue(out.contexts), ...(event.contexts.trace && { trace: event.contexts.trace }) };
  // The SDK names a transaction after the URL, which can contain a table QR token: use the route pattern instead.
  if (out.tags?.route) out.transaction = out.tags.route;
  else delete out.transaction;
  if (out.tags) out.tags = scrubValue(out.tags);
  if (out.breadcrumbs) out.breadcrumbs = out.breadcrumbs.map(scrubBreadcrumb).filter(Boolean);
  return out;
}

/** Sentry `beforeBreadcrumb`: console and HTTP breadcrumbs carry URLs and arbitrary text, so they are dropped. */
export function scrubBreadcrumb(crumb) {
  if (!crumb || ['console', 'http', 'fetch', 'xhr'].includes(crumb.category)) return null;
  return {
    ...crumb,
    message: typeof crumb.message === 'string' ? scrubString(crumb.message) : crumb.message,
    data: crumb.data ? scrubValue(crumb.data) : undefined,
  };
}

let active = false;

/**
 * Starts Sentry when SENTRY_DSN is set. Returns true when reporting is on. `overrides` is for tests
 * (a fake `transport`); never pass secrets through it.
 */
export function initSentry(overrides = {}) {
  const dsn = overrides.dsn ?? env.SENTRY_DSN;
  if (!dsn) return false;
  Sentry.init({
    dsn,
    release: env.SENTRY_RELEASE,
    environment: env.NODE_ENV,
    sendDefaultPii: false, // no IPs, cookies or headers by default
    maxValueLength: 500,
    skipOpenTelemetrySetup: true, // errors only: no tracing, no auto-instrumentation of http/express
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
    // Integrations that record URLs, console output, local variables or the dependency list add nothing we want.
    integrations: (defaults) => defaults.filter((i) => !['Console', 'Http', 'NodeFetch', 'LocalVariables', 'LocalVariablesAsync', 'Modules'].includes(i.name)),
    ...overrides,
  });
  active = true;
  return true;
}

export const isSentryActive = () => active;

/**
 * Report an unexpected (5xx) error from the Express error handler. Only ids and the route pattern are
 * attached; the request itself (body, headers, query, URL) is never read.
 */
export function captureServerError(err, req) {
  if (!active) return;
  Sentry.withScope((scope) => {
    const pattern = req?.route?.path ? `${req.baseUrl ?? ''}${req.route.path}` : 'unmatched';
    scope.setTag('route', `${req?.method ?? 'UNKNOWN'} ${pattern}`);
    if (req?.id) scope.setTag('requestId', String(req.id));
    if (req?.user?.id) scope.setUser({ id: String(req.user.id) });
    if (req?.user?.restaurantId) scope.setTag('restaurantId', String(req.user.restaurantId));
    if (req?.user?.role) scope.setTag('role', String(req.user.role));
    Sentry.captureException(err);
  });
}

/** Flush pending events (graceful shutdown). */
export async function closeSentry(timeoutMs = 2000) {
  if (!active) return;
  active = false;
  await Sentry.close(timeoutMs);
}
