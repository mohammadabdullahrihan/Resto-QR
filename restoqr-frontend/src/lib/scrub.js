// PII scrubbing for error reports (P3-23). Loaded only together with Sentry (lib/monitoring.js), never in the entry.
// Nothing leaves the browser unscrubbed (04 §3, §5.9): no request data, cookies, breadcrumbs or user object; URLs are
// dropped (the page address holds the table QR token); emails, phone numbers, JWTs, bearer tokens and long tokens
// are redacted from every string; keys that look like secrets are redacted from any object.

const SENSITIVE_KEY = /pass(word|wd)?|\bpin\b|token|secret|authorization|cookie|e-?mail|phone|mobile|totp|otp|hash|credential|jwt|api[-_]?key|recovery|challenge|signature/i;
const PATTERNS = [
  [/eyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]*/g, '[token]'], // JWTs (access, table, challenge)
  [/\bBearer\s+[\w.~+/=-]+/gi, 'Bearer [token]'],
  [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]'],
  [/(?<![\d])(?:\+?88)?01[3-9]\d{8}(?![\d])/g, '[phone]'], // Bangladeshi mobile numbers
  [/(\/t\/)[\w-]{16,}/g, '$1[token]'], // table QR token in a customer URL
  [/\b[a-f0-9]{32,}\b/gi, '[hex]'],
];

export const scrubString = (s) => PATTERNS.reduce((out, [re, to]) => out.replace(re, to), s);

export function scrubValue(value, depth = 0) {
  if (typeof value === 'string') return scrubString(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth >= 6) return '[truncated]';
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth + 1));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SENSITIVE_KEY.test(k) ? '[redacted]' : scrubValue(v, depth + 1)]));
}

/** Sentry `beforeSend`: the event reduced to what is safe to report. */
export function scrubEvent(event) {
  const out = { ...event };
  delete out.request; // URL (QR token), headers, cookies, query string
  delete out.user; // never an email, username or IP
  delete out.server_name;
  delete out.breadcrumbs; // navigation/fetch/console crumbs carry URLs and arbitrary text
  delete out.transaction;
  if (typeof out.message === 'string') out.message = scrubString(out.message);
  if (out.exception?.values) {
    out.exception = {
      ...out.exception,
      values: out.exception.values.map((v) => ({
        ...v,
        value: typeof v.value === 'string' ? scrubString(v.value) : v.value,
        ...(v.stacktrace && { stacktrace: { ...v.stacktrace, frames: (v.stacktrace.frames ?? []).map(({ vars: _vars, ...f }) => ({ ...f, filename: typeof f.filename === 'string' ? scrubString(f.filename) : f.filename })) } }),
      })),
    };
  }
  if (out.extra) out.extra = scrubValue(out.extra);
  if (out.tags) out.tags = scrubValue(out.tags);
  if (out.contexts) out.contexts = scrubValue(out.contexts);
  return out;
}
