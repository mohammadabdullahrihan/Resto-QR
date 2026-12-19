import { fromPaisa, toPaisa } from '../../../lib/money.js';

// Prices are typed in taka and stored as integer paisa. All conversion goes through lib/money.js (string
// maths, no floats), so 0.1 + 0.2 style errors cannot reach the server.
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/** "১২০.৫০" -> "120.50": staff may type Bangla digits; the API only understands Western ones. */
export const westernDigits = (s) => String(s ?? '').replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

/** Taka text -> integer paisa, or null when it is not a valid non-negative amount (max 2 decimals). */
export const parseTaka = (text) => toPaisa(westernDigits(text));

/** Like parseTaka but accepts a leading + or - (variant price differences). */
export function parseSignedTaka(text) {
  const s = westernDigits(text).trim().replace('−', '-'); // U+2212 minus
  const negative = s.startsWith('-');
  const paisa = toPaisa(/^[+-]/.test(s) ? s.slice(1) : s);
  return paisa === null ? null : negative ? -paisa : paisa;
}

/** Integer paisa -> the text shown in an input: 12000 -> "120", 12050 -> "120.50", -500 -> "-5". */
export function takaInput(paisa) {
  if (!Number.isSafeInteger(paisa)) return '';
  return paisa < 0 ? `-${takaInput(-paisa)}` : fromPaisa(paisa).replace(/\.00$/, '');
}
