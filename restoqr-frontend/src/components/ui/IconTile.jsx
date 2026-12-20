import { cx } from './cx.js';
import { TONES } from './tones.js';

const SIZES = { sm: ['size-8 rounded-lg', 'size-4'], md: ['size-10 rounded-xl', 'size-5'], lg: ['size-12 rounded-2xl', 'size-6'] };

/**
 * A rounded tinted square holding one lucide icon: KPI tiles, nav items, list rows, empty states. Decorative (aria-hidden):
 * the text beside it carries the meaning. `tone`: brand | success | warning | danger | info | violet | teal | neutral.
 * `solid` swaps the tint for the brand gradient (hero/feature tiles; icon is primary-text on it).
 */
export default function IconTile({ icon: Icon, tone = 'brand', size = 'md', solid = false, className }) {
  const [box, glyph] = SIZES[size];
  return (
    <span aria-hidden="true" className={cx('inline-flex shrink-0 items-center justify-center', box, solid ? 'bg-gradient-brand text-primary-text shadow-glow' : TONES[tone], className)}>
      <Icon className={glyph} />
    </span>
  );
}
