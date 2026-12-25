import { cx } from './ui/index.js';

// The RestoQR logo. Two files per shape, one for light surfaces and one for dark ones (public/brand/); the pair is swapped with
// CSS from the active theme (`.brand-on-light` / `.brand-on-dark` in index.css), so a manual theme switch works as well as the
// system setting. Where a restaurant has its own logo, the restaurant's logo is shown instead (restaurant screens), never both.
const FULL = { sm: 'h-9', md: 'h-12', lg: 'h-16', xl: 'h-24' };
const MARK = { sm: 'size-8', md: 'size-10', lg: 'size-14', xl: 'size-20' };

/** The wordmark: the R tile with "RESTO QR" beside it (about 2:1). The alt text names the product; only the visible copy is announced. */
export function BrandLogo({ size = 'md', className, alt = 'RestoQR' }) {
  return (
    <>
      <img src="/brand/restoqr-on-light.png" alt={alt} width="640" height="322" decoding="async" className={cx('brand-on-light w-auto', FULL[size], className)} />
      <img src="/brand/restoqr-on-dark.png" alt={alt} width="640" height="322" decoding="async" className={cx('brand-on-dark w-auto', FULL[size], className)} />
    </>
  );
}

/** Just the R tile (square): for tight spots next to a name written in text. Decorative by default. */
export function BrandMark({ size = 'md', className, alt = '' }) {
  return (
    <>
      <img src="/brand/restoqr-mark-on-light.png" alt={alt} width="192" height="189" decoding="async" className={cx('brand-on-light shrink-0', MARK[size], className)} />
      <img src="/brand/restoqr-mark-on-dark.png" alt={alt} width="192" height="189" decoding="async" className={cx('brand-on-dark shrink-0', MARK[size], className)} />
    </>
  );
}
