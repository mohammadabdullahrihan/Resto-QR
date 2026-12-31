import { sendNotification } from 'web-push';
import { env } from '../../config/env.js';
import { PushSubscription } from '../../models/PushSubscription.js';
import { runUnscoped, runWithTenant } from '../../utils/tenantContext.js';
import { logger } from '../../utils/logger.js';

// Alerts to staff phones (D96): free Web Push, sent from our own server, no third-party sender account. Off unless the three
// VAPID values are set. The text of an alert is short and carries no guest data: what happened and where (the table label).

export const pushEnabled = () => Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);
export const publicKey = () => (pushEnabled() ? env.VAPID_PUBLIC_KEY : null);

// The server calls whatever address the browser hands over, so only the real push services of the browsers are accepted
// (https, their own host, no port, no credentials): a staff account can never aim this server at an internal address.
const ALLOWED_HOSTS = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/];
export function isPushEndpoint(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && ALLOWED_HOSTS.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
}

// How an alert leaves the server. Tests replace it; production uses web-push.
let transport = (subscription, payload) =>
  sendNotification(subscription, JSON.stringify(payload), {
    TTL: 120, // an alert for a table that wants a waiter is worthless after two minutes
    urgency: 'high',
    topic: payload.tag?.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || undefined,
    vapidDetails: { subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY },
  });
export const setTransport = (fn) => {
  const before = transport;
  transport = fn;
  return before;
};

/** Remember this device for the signed-in person. Signing in on the same device elsewhere moves it (one row per device). */
export async function subscribe(user, { endpoint, keys }) {
  await runUnscoped(() => PushSubscription.deleteMany({ endpoint }));
  const row = await PushSubscription.create({ userId: user.id, role: user.role, endpoint, keys });
  return row;
}

export async function unsubscribe(user, endpoint) {
  await PushSubscription.deleteMany({ endpoint, userId: user.id });
}

/**
 * On Vercel the function is frozen as soon as the response is sent, which would drop an alert still on its way (D104). Vercel's own
 * `waitUntil` keeps it running; it is reached through the request context Vercel puts on `globalThis` (the same hook the
 * `@vercel/functions` package reads, so no dependency is added). Anywhere else there is no such context and this does nothing.
 */
export function keepAlive(promise) {
  try {
    globalThis[Symbol.for('@vercel/request-context')]?.get?.()?.waitUntil?.(promise);
  } catch {
    /* no request context: the process stays alive by itself */
  }
  return promise;
}

/**
 * Alert the devices of these roles in one restaurant. Never throws and never waits for the push services: it is called
 * from an order or a call that has already been saved. A device the service says is gone (404/410) is forgotten.
 */
export function notifyStaff(restaurantId, roles, payload) {
  if (!pushEnabled()) return Promise.resolve();
  return keepAlive(runWithTenant(restaurantId, async () => {
    try {
      const rows = await PushSubscription.find({ role: { $in: roles } }).lean();
      await Promise.all(
        rows.map(async (row) => {
          try {
            await transport({ endpoint: row.endpoint, keys: row.keys }, payload);
          } catch (err) {
            if (err?.statusCode === 404 || err?.statusCode === 410) await PushSubscription.deleteOne({ _id: row._id });
            else logger.warn({ status: err?.statusCode }, 'push send failed'); // never the endpoint or keys
          }
        }),
      );
    } catch (err) {
      logger.warn({ err: err?.message }, 'push lookup failed');
    }
  }));
}
