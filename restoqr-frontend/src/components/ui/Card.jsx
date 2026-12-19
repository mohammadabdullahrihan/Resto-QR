import { forwardRef } from 'react';
import { cx } from './cx.js';

/**
 * A surface with a border (03 §7.3). `interactive` cards should be rendered as a real element
 * (`as="button"` or `as={Link}`) so the whole card is the hit area and the focus ring works.
 */
const Card = forwardRef(function Card({ as: Tag = 'div', interactive = false, selected = false, className, ...rest }, ref) {
  return (
    <Tag
      ref={ref}
      className={cx(
        'block rounded-lg border bg-surface p-4 text-left elevate-sm',
        selected ? 'border-2 border-primary' : 'border-border',
        interactive && 'w-full transition-colors duration-fast hover:bg-surface-2',
        className,
      )}
      {...rest}
    />
  );
});

export default Card;
