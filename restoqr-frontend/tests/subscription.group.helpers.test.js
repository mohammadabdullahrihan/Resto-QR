import {
  allIds,
  currentIds,
  dueIds,
  outletState,
  packageSaving,
  quickIds,
  renewalPrice,
  restaurantIdsFor,
  sameIds,
  ticked,
} from '../src/features/admin/ops/payHelpers.js';

// D76: the selection logic of the group renewal checklist (A10).
const now = Date.parse('2026-12-28T06:00:00Z');
const at = (days) => new Date(now + days * 86_400_000).toISOString();
const outlet = (id, over = {}) => ({ id, name: id, slug: id, subscriptionStatus: 'active', paidUntil: at(30), current: false, ...over });

const OUTLETS = [
  outlet('r1', { current: true, paidUntil: at(5) }), // soon
  outlet('r2', { subscriptionStatus: 'past_due', paidUntil: at(-3) }), // expired
  outlet('r3'), // fine
  outlet('r4', { paidUntil: null }), // never paid
  outlet('r5', { subscriptionStatus: 'suspended', paidUntil: at(-40) }), // suspended
];

describe('group renewal: the state of one location', () => {
  test('suspended, never, expired, soon (7 days or less) and ok', () => {
    expect(outletState(OUTLETS[4], now)).toBe('suspended');
    expect(outletState(OUTLETS[3], now)).toBe('never');
    expect(outletState(OUTLETS[1], now)).toBe('expired');
    expect(outletState(OUTLETS[0], now)).toBe('soon');
    expect(outletState(outlet('x', { paidUntil: at(7) }), now)).toBe('soon');
    expect(outletState(OUTLETS[2], now)).toBe('ok');
  });
});

describe('group renewal: the quick choices', () => {
  test('all ticks every location that is not suspended', () => {
    expect(allIds(OUTLETS)).toEqual(['r1', 'r2', 'r3', 'r4']);
    expect(quickIds('all', OUTLETS, now)).toEqual(['r1', 'r2', 'r3', 'r4']);
  });

  test('due ticks the expired, the 7-days-or-less and the never-paid ones, never a suspended or a fine one', () => {
    expect(dueIds(OUTLETS, now)).toEqual(['r1', 'r2', 'r4']);
    expect(quickIds('due', OUTLETS, now)).toEqual(['r1', 'r2', 'r4']);
  });

  test('current ticks only the restaurant the owner is signed into (nothing when it is suspended)', () => {
    expect(quickIds('current', OUTLETS, now)).toEqual(['r1']);
    expect(currentIds([outlet('r1', { current: true, subscriptionStatus: 'suspended' }), outlet('r2')])).toEqual([]);
  });

  test('a quick choice with nothing to tick is an empty list (the button is disabled)', () => {
    expect(dueIds([outlet('r1', { current: true }), outlet('r2')], now)).toEqual([]);
  });
});

describe('group renewal: what is ticked', () => {
  test('untouched means everything renewable, so a list that arrives later never starts empty', () => {
    expect(ticked(OUTLETS, null)).toEqual(['r1', 'r2', 'r3', 'r4']);
  });

  test('a choice keeps the list order and drops anything not renewable or no longer in the list', () => {
    expect(ticked(OUTLETS, ['r4', 'r1', 'r5', 'gone'])).toEqual(['r1', 'r4']);
    expect(ticked(OUTLETS, [])).toEqual([]);
  });

  test('sameIds ignores order', () => {
    expect(sameIds(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(sameIds(['a'], ['a', 'b'])).toBe(false);
  });
});

describe('group renewal: restaurantIds in the request', () => {
  test('left out when the choice is exactly the current restaurant (the request is then the old one)', () => {
    expect(restaurantIdsFor(OUTLETS, ['r1'])).toBeUndefined();
  });

  test('sent for any other choice: all, a subset, or one other location', () => {
    expect(restaurantIdsFor(OUTLETS, ['r1', 'r2', 'r3', 'r4'])).toEqual(['r1', 'r2', 'r3', 'r4']);
    expect(restaurantIdsFor(OUTLETS, ['r1', 'r2'])).toEqual(['r1', 'r2']);
    expect(restaurantIdsFor(OUTLETS, ['r2'])).toEqual(['r2']);
  });

  test('left out when the restaurant is not in a group', () => {
    expect(restaurantIdsFor([], [])).toBeUndefined();
    expect(restaurantIdsFor([outlet('r1', { current: true })], ['r1'])).toBeUndefined();
  });
});

describe('group renewal: the total', () => {
  const fee = 99_900;
  const four = [outlet('r1', { current: true }), outlet('r2'), outlet('r3'), outlet('r4'), outlet('r5', { subscriptionStatus: 'suspended' })];
  const pkg = { discountPercent: 10, count: 4, totalPaisa: 359_600, plainTotalPaisa: 399_600 };

  test('without a package it is the fee times the number ticked', () => {
    const p = renewalPrice(fee, OUTLETS, ['r1', 'r2'], null);
    expect(p).toEqual({ count: 2, plain: 199_800, total: 199_800, packageApplied: false });
  });

  test('nothing ticked is zero', () => {
    expect(renewalPrice(fee, OUTLETS, [], pkg).total).toBe(0);
  });

  test('ticking every renewable location with a package gives the package price, the plain sum stays for the strike-through', () => {
    const p = renewalPrice(fee, four, ['r1', 'r2', 'r3', 'r4'], pkg);
    expect(p).toEqual({ count: 4, plain: 399_600, total: 359_600, packageApplied: true });
  });

  test('a subset, even with a package on offer, is the plain sum', () => {
    const p = renewalPrice(fee, four, ['r1', 'r2', 'r3'], pkg);
    expect(p).toEqual({ count: 3, plain: 299_700, total: 299_700, packageApplied: false });
  });

  test('the saving of renewing everything together', () => {
    expect(packageSaving(pkg)).toBe(40_000);
    expect(packageSaving(null)).toBe(0);
  });
});
