// Dividing a bill among friends is only arithmetic on integer paisa (a calculator for the cashier, never a record):
// every share is `floor(total / n)` and the first `total % n` shares carry one paisa more, so the shares always add up to
// the total exactly and nobody is short-changed by rounding. Pure functions, no React.

export const MAX_PEOPLE = 20;

/** [{ paisa, count }] from the largest share to the smallest; counts add up to `people`, paisa × count adds up to `total`. */
export function splitShares(total, people) {
  const n = Math.min(Math.max(Math.trunc(people) || 1, 1), MAX_PEOPLE);
  const base = Math.floor(total / n);
  const extra = total % n;
  const out = [];
  if (extra > 0) out.push({ paisa: base + 1, count: extra });
  if (n - extra > 0) out.push({ paisa: base, count: n - extra });
  return out;
}

/** A percent of the bill in whole paisa, half rounded up (the same rule as the server's totals). */
export const percentOf = (amount, percent) => Math.floor((amount * percent + 50) / 100);
