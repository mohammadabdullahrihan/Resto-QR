import i18n from '../src/i18n/index.js';
import { formatDateTime, formatDay, formatWhen } from '../src/lib/format.js';

// Month names follow the interface language; digits stay Western in both (03 §4).
const when = '2026-12-20T09:05:00Z'; // 15:05 in Dhaka

afterEach(async () => i18n.changeLanguage('bn'));

test('Bangla UI: the month is Bangla, the digits are Western, the time is Dhaka time', async () => {
  await i18n.changeLanguage('bn');
  expect(formatDay(when)).toBe('20 ডিসেম্বর, 2026');
  expect(formatDateTime(when)).toMatch(/^20 ডিসেম্বর/);
  expect(formatDateTime(when)).toContain('15:05');
});

test('English UI: the usual short month', async () => {
  await i18n.changeLanguage('en');
  expect(formatDay(when)).toBe('20 Dec 2026');
  expect(formatDateTime(when)).toContain('20 Dec');
});

test('empty input gives an empty string', () => {
  expect(formatDay(null)).toBe('');
  expect(formatDateTime(undefined)).toBe('');
});

// D85: the audit detail names the weekday and the part of the day, in Dhaka time, on a 12-hour clock.
describe('formatWhen', () => {
  const at = (iso) => formatWhen(iso);

  test('Bangla: weekday, date, part of the day and a 12-hour clock', async () => {
    await i18n.changeLanguage('bn');
    expect(at('2026-12-20T16:53:00Z')).toBe('রবিবার, 20 ডিসেম্বর, 2026, রাত 10:53'); // 22:53 in Dhaka
    expect(at('2026-12-20T04:30:00Z')).toBe('রবিবার, 20 ডিসেম্বর, 2026, সকাল 10:30');
    expect(at('2026-12-20T07:05:00Z')).toBe('রবিবার, 20 ডিসেম্বর, 2026, দুপুর 1:05');
    expect(at('2026-12-20T10:00:00Z')).toBe('রবিবার, 20 ডিসেম্বর, 2026, বিকাল 4:00');
    expect(at('2026-12-20T12:15:00Z')).toBe('রবিবার, 20 ডিসেম্বর, 2026, সন্ধ্যা 6:15');
  });

  test('midnight and noon read as 12, and 00:xx Dhaka is night, not morning', async () => {
    await i18n.changeLanguage('bn');
    expect(at('2026-12-19T18:10:00Z')).toBe('রবিবার, 20 ডিসেম্বর, 2026, রাত 12:10'); // 00:10 in Dhaka
    expect(at('2026-12-20T06:00:00Z')).toBe('রবিবার, 20 ডিসেম্বর, 2026, দুপুর 12:00');
  });

  test('English: weekday, date and am/pm', async () => {
    await i18n.changeLanguage('en');
    expect(at('2026-12-20T16:53:00Z')).toBe('Sunday, 20 December 2026, 10:53 pm');
  });

  test('empty input gives an empty string', () => {
    expect(formatWhen(null)).toBe('');
  });
});
