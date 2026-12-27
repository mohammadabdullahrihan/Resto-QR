import { cx } from './cx.js';

const SIZES = { sm: 'size-6', md: 'size-8', lg: 'size-12', xl: 'size-16', '2xl': 'size-24', hero: 'size-32', fill: 'size-3/4' };

/**
 * A 3D icon picture from /brand/3d (names: public/brand/3d/*.webp; sources and licences in public/brand/3d/LICENSES.txt).
 * Decorative (aria-hidden): the text beside it names the thing. Sized by the `size` token, never by hand.
 */
export default function Icon3D({ name, size = 'md', className }) {
  return (
    <img
      src={`/brand/3d/${name}.webp`}
      alt=""
      aria-hidden="true"
      width="192"
      height="192"
      loading="lazy"
      decoding="async"
      draggable="false"
      className={cx('shrink-0 select-none object-contain', SIZES[size] ?? SIZES.md, className)}
    />
  );
}
