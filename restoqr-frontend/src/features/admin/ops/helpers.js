import { addDays, dhakaDate, formatDay } from '../../../lib/format.js';

/** "3 minutes ago" as a translated string; whole minutes/hours/days only. */
export function ageLabel(t, iso, now) {
  const seconds = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return t('ops.age.now');
  if (seconds < 3600) return t('ops.age.minutes', { count: Math.floor(seconds / 60) });
  if (seconds < 86_400) return t('ops.age.hours', { count: Math.floor(seconds / 3600) });
  return t('ops.age.days', { count: Math.floor(seconds / 86_400) });
}

/** 'YYYY-MM-DD' (a Dhaka calendar day) -> "05 Dec 2026". */
export const dayLabel = (day) => (day ? formatDay(new Date(`${day}T00:00:00+06:00`).toISOString()) : '');

/** Date-range presets for the reports screen, as Dhaka days. */
export function presetRange(preset, today = dhakaDate()) {
  if (preset === 'days7') return { from: addDays(today, -6), to: today };
  if (preset === 'days30') return { from: addDays(today, -29), to: today };
  return { from: today, to: today };
}

export const MAX_RANGE_DAYS = 366;
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/** null when the range is usable, else 'incomplete' | 'order' | 'long' (the server enforces the same rules). */
export function rangeProblem({ from, to }) {
  if (!isDay(from) || !isDay(to)) return 'incomplete';
  if (to < from) return 'order';
  if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1 > MAX_RANGE_DAYS) return 'long';
  return null;
}

/** A random 4-digit PIN for the owner to hand to a waiter or kitchen user. */
export function randomPin() {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return String(n % 10_000).padStart(4, '0');
}

export const isPin = (s) => /^\d{4,6}$/.test(s);
