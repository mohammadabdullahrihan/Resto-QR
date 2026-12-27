import { cx } from './cx.js';
import { initialsOf } from './initials.js';
import { TONES } from './tones.js';

const SIZES = { sm: 'size-8 text-caption', md: 'size-10 text-sm', lg: 'size-12 text-lg' };
// Initials get one of these tones, picked from the name so a person keeps their colour.
const PALETTE = ['brand', 'success', 'info', 'violet', 'teal', 'warning'];

const toneOf = (name) => PALETTE[[...name].reduce((n, ch) => (n * 31 + ch.codePointAt(0)) % 997, 7) % PALETTE.length];

/**
 * A person or restaurant: `src` (a logo/photo; give width/height via the size) or initials from `name`. Decorative by default
 * (the name is written next to it); pass `label` to expose it. `size`: sm 32 | md 40 | lg 48.
 */
export default function Avatar({ name = '', src, label, size = 'md', tone, className }) {
  const common = cx('inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-bold ring-2 ring-surface', SIZES[size], className);
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  if (src) return <img src={src} alt={label ?? ''} width={48} height={48} decoding="async" referrerPolicy="no-referrer" className={cx(common, 'object-cover')} />;
  return (
    <span className={cx(common, TONES[tone ?? toneOf(name)])} {...a11y}>
      {initialsOf(name)}
    </span>
  );
}

/** Alias: some screens read better as <Initials name="…" />. */
export { Avatar as Initials };
