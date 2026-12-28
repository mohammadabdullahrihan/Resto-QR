import { errorCode, errorMessage } from '../../../lib/errors.js';
import { presetRange } from './helpers.js';

// A11 (D71): pure helpers of the Outlets screen. No React, no network: the figures themselves always come from the server.

export const PERIODS = ['today', 'days7', 'days30'];

/** The report's `from`/`to` (Dhaka days) for a period button. An unknown period falls back to today. */
export const periodRange = (period, today) => presetRange(PERIODS.includes(period) ? period : 'today', today);

/** Best first (by net sales, then name), without touching the input. A negative net ranks below zero. */
export const rankOutlets = (outlets = []) => [...outlets].sort((a, b) => b.net - a.net || String(a.name).localeCompare(String(b.name)));

/**
 * Width of an outlet's bar, 0-100 (a whole percent): its net sales as a share of the LARGEST outlet, so the leader fills the bar.
 * Nothing sold (or a net below zero) is an empty bar; a small positive figure still gets a visible sliver (2).
 */
export function barPercent(net, largest) {
  if (!(net > 0) || !(largest > 0)) return 0;
  return Math.min(100, Math.max(2, Math.round((net / largest) * 100)));
}

/** An outlet's part of the group's net sales as a whole percent, or null when the group's total is not above zero (there is no share to speak of). */
export function shareOfTotal(net, total) {
  if (!(total > 0) || !(net > 0)) return null;
  return Math.min(100, Math.round((net / total) * 100));
}

/** The largest net among the outlets (0 when none is above zero). */
export const largestNet = (outlets = []) => outlets.reduce((best, o) => (o.net > best ? o.net : best), 0);

/** Today's row of an outlet (orders, net, open tables) from `GET /outlets/overview`, or null while that has not loaded. */
export const todayOf = (overview, id) => overview?.outlets?.find((o) => o.id === id) ?? null;

/** A suspended outlet cannot be switched to (the server answers 404 for it). */
export const canSwitchTo = (outlet) => outlet.subscriptionStatus !== 'suspended';

/** The three counts of a finished copy as whole numbers, a missing or odd value counting as 0. */
export function copyCounts(result) {
  const n = (v) => (Number.isSafeInteger(v) && v > 0 ? v : 0);
  return { categories: n(result?.categoriesCreated), items: n(result?.itemsCreated), skipped: n(result?.itemsSkipped) };
}

/** True when the copy added nothing new (everything was already there, or the source had nothing). */
export const copyAddedNothing = (result) => {
  const { categories, items } = copyCounts(result);
  return categories === 0 && items === 0;
};

/** "3 টা ক্যাটাগরি, 12 টা আইটেম যোগ হয়েছে, 4 টা আগে থেকেই ছিল": the three counts merged into the one result sentence. */
export function copySentence(t, result) {
  const { categories, items, skipped } = copyCounts(result);
  return [t('ops.outlets.copy.cats', { count: categories }), t('ops.outlets.copy.added', { count: items }), t('ops.outlets.copy.skipped', { count: skipped })].join(', ');
}

/**
 * What to tell the owner when a switch or a copy fails. A 404 (the outlet is not in the group, or is not active) is plain words about
 * the outlet; work still waiting to be sent from this device has its own sentence; everything else goes through the shared mapping.
 * The wording lives in shell.json (always loaded): the header switcher uses it on pages whose own area may not be loaded.
 */
export function outletErrorMessage(t, err) {
  const code = errorCode(err);
  if (code === 'NOT_FOUND') return t('adminNav.switcher.error.notFound');
  if (code === 'OUTBOX_PENDING') return t('adminNav.switcher.error.unsent');
  return errorMessage(t, err);
}
