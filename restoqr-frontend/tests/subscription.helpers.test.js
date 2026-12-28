import { daysUntil, isBdMobile, isTrxId, normalizeSender, normalizeTrx, periodState } from '../src/features/admin/ops/payHelpers.js';

// D67: the owner's payment form mirrors the server's rules (TrxID 8-12 [A-Z0-9], a Bangladeshi mobile number).
describe('payment form helpers', () => {
  test('a TrxID is upper-cased and loses its spaces', () => {
    expect(normalizeTrx(' bk7h 2k9lq ')).toBe('BK7H2K9LQ');
  });

  test('a TrxID needs 8 to 12 letters or digits', () => {
    expect(isTrxId('BK7H2K9L')).toBe(true);
    expect(isTrxId('BK7H2K9LQ123')).toBe(true);
    expect(isTrxId('BK7H2K9')).toBe(false);
    expect(isTrxId('BK7H2K9LQ1234')).toBe(false);
    expect(isTrxId('BK7H-2K9LQ')).toBe(false);
  });

  test('a sender number loses spaces and dashes, Bangla digits become Western', () => {
    expect(normalizeSender('০১৭০০ ০০০০-০২')).toBe('01700000002');
  });

  test('a Bangladeshi mobile number is 01XXXXXXXXX or +8801XXXXXXXXX', () => {
    expect(isBdMobile('01700000002')).toBe(true);
    expect(isBdMobile('+8801700000002')).toBe(true);
    expect(isBdMobile('0170000000')).toBe(false);
    expect(isBdMobile('01200000002')).toBe(false);
    expect(isBdMobile('+8802700000002')).toBe(false);
  });
});

describe('paid period state', () => {
  const now = Date.parse('2026-12-28T06:00:00Z');
  const at = (days) => new Date(now + days * 86_400_000).toISOString();

  test('never paid, expired, soon (7 days or less) and ok', () => {
    expect(periodState(null, now)).toBe('never');
    expect(periodState(at(-1), now)).toBe('expired');
    expect(periodState(at(7), now)).toBe('soon');
    expect(periodState(at(8), now)).toBe('ok');
  });

  test('days are rounded up', () => {
    expect(daysUntil(at(2.2), now)).toBe(3);
  });
});
