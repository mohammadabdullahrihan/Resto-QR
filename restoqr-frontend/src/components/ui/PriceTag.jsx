import { formatTaka } from '../../lib/money.js';
import { cx } from './cx.js';

const SIZES = { sm: 'text-base', md: 'text-lg', lg: 'type-heading', xl: 'type-title' };

/**
 * A price for menu rows and totals: integer paisa in, "৳120" out, bold and tabular. `prefix` / `suffix` are nodes the caller
 * translates ("from", "each"); `compareAtPaisa` draws a struck-through old price (pass `compareLabel`, the screen-reader
 * wording, e.g. "was"). `tone="brand"` colours the price with the primary colour (>= 4.5 on bg and surface).
 */
export default function PriceTag({ paisa, compareAtPaisa, compareLabel, prefix, suffix, size = 'md', tone = 'default', className }) {
  return (
    <span className={cx('inline-flex flex-wrap items-baseline gap-x-2 tabular-nums', className)}>
      {prefix && <span className="text-sm text-text-2">{prefix}</span>}
      <span className={cx('font-bold', SIZES[size], tone === 'brand' ? 'text-primary' : 'text-text')}>{formatTaka(paisa)}</span>
      {compareAtPaisa != null && (
        <span className="text-sm text-text-2 line-through">
          {compareLabel && <span className="sr-only">{compareLabel} </span>}
          {formatTaka(compareAtPaisa)}
        </span>
      )}
      {suffix && <span className="text-sm text-text-2">{suffix}</span>}
    </span>
  );
}
