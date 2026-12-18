// Business-day helpers. The product runs in Bangladesh: reports and order numbers use the
// Asia/Dhaka calendar day (docs/04_TRD.md §4). Bangladesh has no daylight-saving time today, so
// Dhaka is a fixed UTC+06:00; tests cross-check this against the platform's tz database so a
// future rule change is noticed.

export const DHAKA_TZ = 'Asia/Dhaka';
export const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Dhaka calendar day of an instant, as 'YYYY-MM-DD'. */
export function dhakaDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) throw new RangeError('invalid date');
  return new Date(d.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a real calendar day string like '2026-12-19' (rejects '2026-02-30'). */
export function isDhakaDay(day) {
  if (typeof day !== 'string' || !DAY_RE.test(day)) return false;
  const d = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

/** [start, end) instants (UTC) covering one Dhaka calendar day. */
export function dhakaDayBounds(day) {
  if (!isDhakaDay(day)) throw new RangeError(`invalid day: ${day}`);
  const start = new Date(Date.parse(`${day}T00:00:00.000Z`) - DHAKA_OFFSET_MS);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

/** [start, end) covering from..to inclusive Dhaka days. */
export function dhakaRangeBounds(fromDay, toDay) {
  const from = dhakaDayBounds(fromDay);
  const to = dhakaDayBounds(toDay);
  if (to.start < from.start) throw new RangeError('range end is before range start');
  return { start: from.start, end: to.end };
}

/** Number of Dhaka days in an inclusive range (for the 366-day report cap). */
export function dhakaDaysInRange(fromDay, toDay) {
  const { start, end } = dhakaRangeBounds(fromDay, toDay);
  return Math.round((end - start) / DAY_MS);
}
