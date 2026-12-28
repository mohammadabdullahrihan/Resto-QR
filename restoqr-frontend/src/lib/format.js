// Dates and times are shown in Asia/Dhaka with Western digits in both languages (03 §4: unambiguous
// for cashiers and the kitchen). No date library: Intl is enough (04 §1 forbids moment/dayjs).
import i18n from '../i18n/index.js';

const TZ = 'Asia/Dhaka';
const make = (locale, opts) => new Intl.DateTimeFormat(locale, { timeZone: TZ, hourCycle: 'h23', ...opts });
const time = make('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

// The month is written in the interface language ("২০ ডিসেম্বর" in Bangla, "20 Dec" in English); the digits stay Western (`-u-nu-latn`).
const cache = new Map();
const localised = (kind) => {
  const locale = i18n.language === 'en' ? 'en-GB' : 'bn-BD-u-nu-latn';
  const key = `${kind}|${locale}`;
  if (!cache.has(key)) {
    // Bangla short months are clumsy abbreviations with a comma ("ডিসে,"), so Bangla gets the full month name.
    const month = locale === 'en-GB' ? 'short' : 'long';
    cache.set(key, make(locale, kind === 'day' ? { day: '2-digit', month, year: 'numeric' } : { day: '2-digit', month, hour: '2-digit', minute: '2-digit' }));
  }
  return cache.get(key);
};

export const formatTime = (iso) => (iso ? time.format(new Date(iso)) : '');
// Bangla puts a clumsy " এ " ("at") between the date and the time ("20 ডিসেম্বর এ 22:53"); a comma reads better.
export const formatDateTime = (iso) => (iso ? localised('dateTime').format(new Date(iso)).replace(/\s+এ\s+/u, ', ') : '');
// The full moment, for a place that has room: weekday, date, part of the day and a 12-hour clock, in Dhaka time
// ("রোববার, ২০ ডিসেম্বর ২০২৬, রাত ১০:৫৩" / "Sunday, 20 December 2026, 10:53 pm"). Digits stay Western like everywhere else.
const BN_PERIODS = [
  [4, 'সকাল'],
  [12, 'দুপুর'],
  [16, 'বিকাল'],
  [18, 'সন্ধ্যা'],
  [20, 'রাত'],
];
const bnPeriod = (h) => (BN_PERIODS.slice().reverse().find(([from]) => h >= from) ?? [0, 'রাত'])[1];
const dateParts = new Map();
export function formatWhen(iso) {
  if (!iso) return '';
  const en = i18n.language === 'en';
  const locale = en ? 'en-GB' : 'bn-BD-u-nu-latn';
  if (!dateParts.has(locale)) dateParts.set(locale, make(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  const when = new Date(iso);
  const hour = Number(time.format(when).slice(0, 2));
  const minute = time.format(when).slice(3, 5);
  const clock = `${hour % 12 === 0 ? 12 : hour % 12}:${minute}`;
  const day = dateParts.get(locale).format(when);
  return en ? `${day}, ${clock} ${hour < 12 ? 'am' : 'pm'}` : `${day}, ${bnPeriod(hour)} ${clock}`;
}
export const formatDay = (iso) => (iso ? localised('day').format(new Date(iso)) : '');
/** 'YYYY-MM-DD' of an instant in Dhaka: what the reports API expects for `from`/`to`. */
export const dhakaDate = (when = Date.now()) => dayKey.format(new Date(when));
export const addDays = (isoDay, n) => {
  const d = new Date(`${isoDay}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Whole seconds since an ISO time (never negative). */
export const elapsedSeconds = (iso, now = Date.now()) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
/** 125 → "02:05"; an hour or more → "1:02:05". */
export function mmss(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

/** Item/category name in the UI language; Bangla is the stored source, English only when the owner filled it in. */
export const localName = (obj, lng) => (lng === 'en' && obj.nameEn) || obj.nameBn;
