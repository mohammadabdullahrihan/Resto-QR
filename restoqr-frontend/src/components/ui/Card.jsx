import { forwardRef } from 'react';
import { cx } from './cx.js';

// The look lives in index.css (surface-*), so a card costs a few bytes of JS in the customer bundle.
const VARIANTS = {
  default: 'surface-card', // hairline edge + shadow-sm
  flat: 'surface-flat', // hairline edge, no shadow (lists inside cards, dense tables)
  raised: 'surface-raised', // shadow-md: summary panels, the thing to look at
  tinted: 'surface-tinted', // brand-soft wash: tips, highlights, "your table" panels
};
const PADDING = { md: 'p-4', lg: 'p-5 md:p-6', none: '' };

/**
 * A surface (03 §7.3). `variant`: default | flat | raised | tinted | interactive. `interactive` (or variant="interactive")
 * adds hover lift + brand edge and should be a real element (`as="button"` or `as={Link}`) so the whole card is the
 * hit area and the focus ring works. `selected` = 2 px primary ring on a brand-soft fill. `padding`: md (default) | lg | none.
 */
const Card = forwardRef(function Card(
  { as: Tag = 'div', variant = 'default', interactive = false, selected = false, padding = 'md', className, ...rest },
  ref,
) {
  const tap = interactive || variant === 'interactive';
  return (
    <Tag
      ref={ref}
      className={cx(
        'block text-left',
        VARIANTS[variant] ?? VARIANTS.default,
        PADDING[padding],
        selected && 'border-primary bg-brand-soft ring-2 ring-primary',
        tap && 'surface-interactive w-full',
        className,
      )}
      {...rest}
    />
  );
});

export default Card;
