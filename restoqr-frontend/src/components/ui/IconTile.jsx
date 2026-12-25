import { cx } from './cx.js';

const SIZES = { sm: ['size-8', 'size-4'], md: ['size-10', 'size-5'], lg: ['size-12', 'size-6'] };

// A bare outline icon, no tinted square, no fill. Only states that carry meaning take a colour (success, warning, danger, info);
// everything else is neutral grey, and `solid` (the old gradient hero tile) is just the brand colour on the glyph.
const GLYPH = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  info: 'text-info',
  neutral: 'text-text-2',
};

/**
 * One lucide icon in a fixed square so rows stay aligned (nav items, list rows, empty states). Decorative (aria-hidden): the
 * text beside it carries the meaning. `tone` only matters for success | warning | danger | info; any other tone is neutral.
 * `solid` marks the one featured icon on a screen: it takes the brand colour.
 */
export default function IconTile({ icon: Icon, tone = 'neutral', size = 'md', solid = false, className }) {
  const [box, glyph] = SIZES[size];
  return (
    <span aria-hidden="true" className={cx('inline-flex shrink-0 items-center justify-center', box, solid ? 'text-primary' : GLYPH[tone] ?? GLYPH.neutral, className)}>
      <Icon className={glyph} strokeWidth={1.75} />
    </span>
  );
}
