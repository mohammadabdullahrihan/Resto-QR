// Client of the control channel in e2e/stack.mjs (localhost only): data resets and server-side time tricks.
const BASE = `http://127.0.0.1:${process.env.E2E_CTRL_PORT || 47199}`;

async function call(method, path) {
  const res = await fetch(`${BASE}${path}`, { method });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`control ${method} ${path} -> ${res.status} ${body.error ?? ''}`);
  return body;
}

/** Empty the database and plant the demo restaurant again. Every spec starts here. */
export const resetData = () => call('POST', '/reset');
/** The customer URL path of a table (what its QR sticker encodes): /r/demo/t/<token>. */
export const tableLink = async (label = '1') => (await call('GET', `/table-link?label=${encodeURIComponent(label)}`)).path;
/** Pretend five minutes passed: every wrong-PIN approval lock (requester + approver pair) ends. */
export const expireApprovalLocks = () => call('POST', '/approval-locks/expire');
