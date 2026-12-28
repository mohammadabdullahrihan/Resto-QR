import { cx } from '../../components/ui/index.js';
import { Parallax, Stagger, StaggerItem } from '../../components/motion/index.js';
import { photo, photoSize } from './site.js';

// Decorative dish photos (CC0, see public/brand/dishes/CREDITS.md): alt is empty because the text beside them says the same, width and
// height are always set (no layout shift), and everything below the fold loads lazily.

/** One photo. `eager` only for the picture above the fold. */
export function Pic({ name, className, eager = false }) {
  const { width, height } = photoSize(name);
  return <img src={photo(name)} width={width} height={height} alt="" loading={eager ? undefined : 'lazy'} decoding="async" className={cx('object-cover', className)} />;
}

/** Round photos that overlap like the waiter's inbox (DishStack). `size` is a whole class name such as "size-10". */
export function PhotoStack({ names, size = 'size-10', className }) {
  return (
    <span aria-hidden="true" className={cx('flex shrink-0 items-center -space-x-3', className)}>
      {names.map((name) => (
        <Pic key={name} name={name} className={cx('rounded-full ring-2 ring-surface', size)} />
      ))}
    </span>
  );
}

/**
 * Photos of uneven sizes in two columns, every corner rounded-3xl: a table full of dishes. Each tile is [photo, aspect class]; the
 * columns are a 3:2 split so the tiles never line up. Decorative, so the caller does not need to hide it.
 */
export function Mosaic({ left, right, className }) {
  const col = (tiles) =>
    tiles.map(([name, aspect]) => (
      <StaggerItem data-motion key={name} className={cx('overflow-hidden rounded-3xl border-2 border-surface elevate-soft', aspect)}>
        <Pic name={name} className="size-full" />
      </StaggerItem>
    ));
  return (
    <Stagger data-motion aria-hidden="true" className={cx('grid grid-cols-5 items-start gap-3 md:gap-4', className)}>
      <div className="col-span-3 grid gap-3 md:gap-4">{col(left)}</div>
      <div className="col-span-2 grid gap-3 pt-6 md:gap-4 md:pt-10">{col(right)}</div>
    </Stagger>
  );
}

/** A row of tall and short photos side by side: a counter full of dishes. Tiles are [photo, aspect class]. */
export function Strip({ tiles, cols = 'grid-cols-2 sm:grid-cols-4', className }) {
  return (
    <Parallax distance={14}>
      <Stagger data-motion aria-hidden="true" className={cx('grid items-end gap-3 md:gap-4', cols, className)}>
        {tiles.map(([name, aspect, extra]) => (
          <StaggerItem data-motion key={name} className={cx('overflow-hidden rounded-3xl border-2 border-surface elevate-soft', aspect, extra)}>
            <Pic name={name} className="size-full" />
          </StaggerItem>
        ))}
      </Stagger>
    </Parallax>
  );
}

/** Big round plate with small ones around it: the "plate" visual of the pricing page. */
export function PlateSpread({ className }) {
  return (
    <Parallax distance={22} aria-hidden="true" className={cx('relative aspect-square w-full', className)}>
      <div className="absolute inset-4 overflow-hidden rounded-full border-4 border-surface elevate-lg">
        <Pic name="fish-curry" className="size-full" />
      </div>
      <Pic name="samosa" className="absolute -right-2 top-4 size-20 rounded-full border-4 border-surface elevate-md md:size-24" />
      <Pic name="rasmalai" className="absolute -left-2 bottom-8 size-16 rounded-full border-4 border-surface elevate-md md:size-20" />
      <Pic name="lemonade" className="absolute -bottom-2 right-10 size-16 rounded-full border-4 border-surface elevate-md" />
    </Parallax>
  );
}
