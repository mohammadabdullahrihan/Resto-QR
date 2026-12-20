import i18n from '../src/i18n/index.js';
import { formatDateTime, formatDay } from '../src/lib/format.js';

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
