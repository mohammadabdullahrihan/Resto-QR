// Dates for the guide's cover and footer: Asia/Dhaka, Western digits, the month in the interface language (like lib/format.js, plus the year).
const TZ = 'Asia/Dhaka';

const day = (lng) => new Intl.DateTimeFormat(lng === 'en' ? 'en-GB' : 'bn-BD-u-nu-latn', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' });
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** { date: '28 December 2026', time: '14:05' } for an instant, in Dhaka. */
export function dhakaParts(when, lng) {
  return { date: day(lng).format(when), time: clock.format(when) };
}

/** Characters a file name cannot hold are dropped from the suggested PDF name (the browser would do it anyway; this keeps the title tidy). */
// eslint-disable-next-line no-control-regex -- the control characters are exactly what a file name must not hold
export const fileSafe = (text) => String(text ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ').trim();
