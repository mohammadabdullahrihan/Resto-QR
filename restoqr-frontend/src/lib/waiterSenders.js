import { useEffect, useState } from 'react';
import { api, ApiError } from './api.js';
import { db } from './offlineDb.js';
import { queryClient } from './queryClient.js';
import { flush, registerSenders, usePendingCount } from './syncQueue.js';

// Waiter outbox items (docs/02 §2.2, §5):
//   'order'  payload { clientOrderId, tableId, items[], tableNote?, meta? }  → POST /orders
//   'status' payload { orderId, status, meta? }                             → PATCH /orders/:id/status
// `meta` is display-only (table label, line names) for the pending/parked list; it is never sent.
//
// syncQueue retries every failure with back-off, which is right for a dead network or a 5xx but wrong for
// a request the server will never accept (400/404/409…). For those the sender PARKS the row (status 'failed',
// with the error code) so the badge shows "not synced" and the waiter chooses retry or discard. The row is
// kept: nothing a waiter typed is lost silently.

const listeners = new Set();
const notify = () => listeners.forEach((l) => l());

/** A 4xx the server will repeat forever. 401 (session), 408 and 429 are worth another try. */
const isPermanent = (e) => e instanceof ApiError && e.status >= 400 && e.status < 500 && ![401, 408, 429].includes(e.status);

async function park(clientId, err) {
  await db.outbox.where('clientId').equals(clientId).modify({ status: 'failed', error: { code: err.code, status: err.status } });
  notify();
  // The queue stops its pass at a failure; give the items behind this one a chance right away.
  setTimeout(() => flush(), 250);
}

async function guarded(clientId, send) {
  try {
    return await send();
  } catch (e) {
    if (isPermanent(e)) await park(clientId, e);
    throw e;
  }
}

const RANK = { placed: 0, confirmed: 1, preparing: 2, ready: 3, served: 4, paid: 5 };

/** The response to a status change was lost and the retry got 409: if the order is already there, it worked. */
async function alreadyThere(orderId, status) {
  try {
    const { order } = await api(`/orders/${orderId}`);
    return (RANK[order.status] ?? -1) >= RANK[status];
  } catch {
    return false;
  }
}

const refreshLists = () => {
  queryClient.invalidateQueries({ queryKey: ['orders'] });
  queryClient.invalidateQueries({ queryKey: ['sessions'] });
};

export const waiterSenders = {
  // The order's idempotency key is chosen by the screen (payload.clientOrderId) or, failing that, is the outbox
  // clientId: either way it is the same on every retry, so the server never creates a second order.
  order: (p, clientId) =>
    guarded(clientId, async () => {
      await api('/orders', {
        method: 'POST',
        body: { clientOrderId: p.clientOrderId ?? clientId, tableId: p.tableId, items: p.items, ...(p.tableNote && { tableNote: p.tableNote }) },
      });
      refreshLists();
    }),

  status: (p, clientId) =>
    guarded(clientId, async () => {
      try {
        await api(`/orders/${p.orderId}/status`, { method: 'PATCH', body: { status: p.status } });
      } catch (e) {
        if (!(e instanceof ApiError && e.code === 'ORDER_STATE_INVALID' && (await alreadyThere(p.orderId, p.status)))) throw e;
      }
      refreshLists();
    }),
};

/** Idempotent: call from anywhere that mounts the waiter app (or the staff layout). */
export const registerWaiterSenders = () => registerSenders(waiterSenders);

const KINDS = ['order', 'status'];

/** Waiter rows waiting to sync, and rows parked after a permanent error. Re-reads when the queue changes. */
export function useWaiterOutbox() {
  const [rows, setRows] = useState({ pending: [], failed: [] });
  const pendingCount = usePendingCount();

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const all = await db.outbox.where('status').anyOf('pending', 'failed').sortBy('createdAt').catch(() => []);
      if (!alive) return;
      const mine = all.filter((r) => KINDS.includes(r.type));
      setRows({ pending: mine.filter((r) => r.status === 'pending'), failed: mine.filter((r) => r.status === 'failed') });
    };
    load();
    listeners.add(load);
    return () => {
      alive = false;
      listeners.delete(load);
    };
  }, [pendingCount]);

  return rows;
}

/** Put a parked row back in the queue and try it now. */
export async function retryParked(id) {
  await db.outbox.update(id, { status: 'pending', attempts: 0, nextTryAt: 0, error: null });
  notify();
  await flush();
}

export async function discardParked(id) {
  await db.outbox.delete(id);
  notify();
}
