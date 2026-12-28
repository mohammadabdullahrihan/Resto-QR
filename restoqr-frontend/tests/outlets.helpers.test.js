import i18n from '../src/i18n/index.js';
import { addDays } from '../src/lib/format.js';
import { ApiError } from '../src/lib/api.js';
import { barPercent, canSwitchTo, copyAddedNothing, copyCounts, copySentence, largestNet, outletErrorMessage, periodRange, rankOutlets, shareOfTotal, todayOf } from '../src/features/admin/ops/outletHelpers.js';

const t = i18n.t.bind(i18n);

// A11 (D71): the pure parts of the Outlets screen. The figures themselves are the server's; these only place them.
describe('period to Dhaka date range', () => {
  const today = '2026-12-28';

  test('today is one day, 7 days and 30 days end today and include it', () => {
    expect(periodRange('today', today)).toEqual({ from: today, to: today });
    expect(periodRange('days7', today)).toEqual({ from: addDays(today, -6), to: today });
    expect(periodRange('days30', today)).toEqual({ from: '2026-11-29', to: today });
  });

  test('an unknown period falls back to today', () => {
    expect(periodRange('custom', today)).toEqual({ from: today, to: today });
  });

  test('the range crosses a year end in calendar days', () => {
    expect(periodRange('days7', '2027-01-03')).toEqual({ from: '2026-12-28', to: '2027-01-03' });
  });
});

describe('ranking and shares', () => {
  const rows = [
    { id: 'a', name: 'Alpha', net: 100 },
    { id: 'b', name: 'Beta', net: 300 },
    { id: 'c', name: 'Gamma', net: 300 },
    { id: 'd', name: 'Delta', net: -50 },
  ];

  test('best net first, ties by name, the input untouched', () => {
    const copy = [...rows];
    expect(rankOutlets(rows).map((o) => o.id)).toEqual(['b', 'c', 'a', 'd']);
    expect(rows).toEqual(copy);
  });

  test('no rows is no ranking', () => {
    expect(rankOutlets(undefined)).toEqual([]);
  });

  test('a bar is the outlet net as a whole percent of the largest outlet', () => {
    expect(largestNet(rows)).toBe(300);
    expect(barPercent(300, 300)).toBe(100);
    expect(barPercent(150, 300)).toBe(50);
    expect(barPercent(100, 300)).toBe(33);
  });

  test('a tiny positive figure still gets a sliver, nothing or a loss gets an empty bar', () => {
    expect(barPercent(1, 100000)).toBe(2);
    expect(barPercent(0, 300)).toBe(0);
    expect(barPercent(-50, 300)).toBe(0);
    expect(barPercent(100, 0)).toBe(0);
  });

  test('the share of the group total is a whole percent, or null when there is no positive total', () => {
    expect(shareOfTotal(1580000, 5040000)).toBe(31);
    expect(shareOfTotal(5040000, 5040000)).toBe(100);
    expect(shareOfTotal(100, 0)).toBeNull();
    expect(shareOfTotal(100, -5)).toBeNull();
    expect(shareOfTotal(-10, 100)).toBeNull();
  });

  test('the largest net is 0 when nothing was sold', () => {
    expect(largestNet([{ net: 0 }, { net: -5 }])).toBe(0);
    expect(largestNet(undefined)).toBe(0);
  });
});

describe('outlet rows', () => {
  test("today's row of an outlet comes from the overview by id", () => {
    const overview = { outlets: [{ id: 'a', net: 1 }, { id: 'b', net: 2 }] };
    expect(todayOf(overview, 'b')).toEqual({ id: 'b', net: 2 });
    expect(todayOf(overview, 'z')).toBeNull();
    expect(todayOf(undefined, 'a')).toBeNull();
  });

  test('a suspended outlet cannot be switched to', () => {
    expect(canSwitchTo({ subscriptionStatus: 'active' })).toBe(true);
    expect(canSwitchTo({ subscriptionStatus: 'past_due' })).toBe(true);
    expect(canSwitchTo({ subscriptionStatus: 'suspended' })).toBe(false);
  });
});

describe('copy result', () => {
  test('the three counts as whole numbers, a missing or odd value is 0', () => {
    expect(copyCounts({ categoriesCreated: 3, itemsCreated: 27, itemsSkipped: 4 })).toEqual({ categories: 3, items: 27, skipped: 4 });
    expect(copyCounts({ categoriesCreated: -1, itemsCreated: 'x' })).toEqual({ categories: 0, items: 0, skipped: 0 });
    expect(copyCounts(undefined)).toEqual({ categories: 0, items: 0, skipped: 0 });
  });

  test('nothing new was added when no category and no item was created', () => {
    expect(copyAddedNothing({ categoriesCreated: 0, itemsCreated: 0, itemsSkipped: 9 })).toBe(true);
    expect(copyAddedNothing({ categoriesCreated: 0, itemsCreated: 1, itemsSkipped: 0 })).toBe(false);
  });

  test('the counts are merged into the one sentence, in the owner\'s words', async () => {
    await i18n.changeLanguage('bn');
    expect(copySentence(t, { categoriesCreated: 3, itemsCreated: 12, itemsSkipped: 4 })).toBe('3 টা ক্যাটাগরি, 12 টা আইটেম যোগ হয়েছে, 4 টা আগে থেকেই ছিল');
  });

  test('English uses the right plural', async () => {
    await i18n.changeLanguage('en');
    try {
      expect(copySentence(t, { categoriesCreated: 1, itemsCreated: 1, itemsSkipped: 2 })).toBe('1 category, 1 item added, 2 were already there');
      expect(copySentence(t, { categoriesCreated: 0, itemsCreated: 5, itemsSkipped: 0 })).toBe('0 categories, 5 items added, 0 were already there');
    } finally {
      await i18n.changeLanguage('bn');
    }
  });
});

describe('error wording', () => {
  test('a 404 is plain words about the outlet, never a code', () => {
    expect(outletErrorMessage(t, new ApiError(404, 'NOT_FOUND', 'x'))).toBe(t('adminNav.switcher.error.notFound'));
  });

  test('work still queued on this device has its own sentence', () => {
    expect(outletErrorMessage(t, Object.assign(new Error('x'), { code: 'OUTBOX_PENDING' }))).toBe(t('adminNav.switcher.error.unsent'));
  });

  test('anything else goes through the shared mapping', () => {
    expect(outletErrorMessage(t, new ApiError(403, 'ACCOUNT_SUSPENDED', 'x'))).toBe(t('errors.ACCOUNT_SUSPENDED'));
  });
});
