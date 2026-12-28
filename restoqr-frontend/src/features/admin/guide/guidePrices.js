import { useMemo } from 'react';
import { formatTaka } from '../../../lib/money.js';
import { GROUP_DISCOUNT_TIERS, groupMonthlyPaisa } from '../../../lib/pricing.js';
import { usePublicOffer } from '../../offer/offerApi.js';

// The figures the manual prints. They are read live, never typed into a sentence:
//   the monthly fee      the running site offer's price (`GET /public/offer`), else the regular price;
//   the regular price    the offer's own `regularPaisa`, else the static fallback below (when the offer endpoint cannot be reached or there is none);
//   the package tiers    `GROUP_DISCOUNT_TIERS` / `groupMonthlyPaisa` from lib/pricing.js (the server charges with the same functions).
// The one-time setup and the extra-outlet add-on are the price card's facts (docs/02 H4, D70, D74); they are constants here because no endpoint serves them.

/** The regular monthly price when nothing live is known: the server's default `SUBSCRIPTION_FEE_PAISA` and the price card's line, ৳1,999. */
export const REGULAR_FALLBACK_PAISA = 199_900;
export const SETUP_PAISA = 500_000;
export const EXTRA_OUTLET_PAISA = 100_000;
export const PERIOD_DAYS = 30;

/** Example group sizes for the package table: the first location count of each tier, ascending ([4, 6, 11]). */
const tierRows = (feePaisa) => {
  const tiers = [...GROUP_DISCOUNT_TIERS].sort((a, b) => a.minLocations - b.minLocations);
  return tiers.map((tier, i) => {
    const next = tiers[i + 1];
    const count = tier.minLocations;
    return {
      key: String(tier.minLocations),
      from: tier.minLocations,
      to: next ? next.minLocations - 1 : null, // null: "and more"
      percent: tier.percent,
      count,
      total: groupMonthlyPaisa(feePaisa, count),
      plain: feePaisa * count,
    };
  });
};

/**
 * The live figures and the values the manual's sentences are filled with (`{{fee}}`, `{{regular}}`, `{{offerPrice}}`, `{{setup}}`, `{{outlet}}`,
 * `{{setup3}}`, `{{period}}`). The offer's end time (`{{ends}}`) is formatted by the caller, which knows the language. `offer` is null when none runs.
 */
export function useGuidePrices() {
  const { offer } = usePublicOffer();
  return useMemo(() => {
    const regular = offer?.regularPaisa ?? REGULAR_FALLBACK_PAISA;
    const fee = offer?.offerPaisa ?? regular;
    const setup3 = SETUP_PAISA + 2 * EXTRA_OUTLET_PAISA;
    return {
      offer,
      regularPaisa: regular,
      feePaisa: fee,
      rows: tierRows(fee),
      vars: {
        fee: formatTaka(fee),
        regular: formatTaka(regular),
        offerPrice: formatTaka(offer?.offerPaisa ?? fee),
        setup: formatTaka(SETUP_PAISA),
        outlet: formatTaka(EXTRA_OUTLET_PAISA),
        setup3: formatTaka(setup3),
        period: PERIOD_DAYS,
      },
    };
  }, [offer]);
}
