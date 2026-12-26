import { useMemo } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { cx } from '../ui/index.js';
import { useStaffMenu } from '../../features/waiter/api.js';
import { thumbUrl } from '../../features/customer/util.js';

// Whole class names so Tailwind sees them. The photo is a square so a dish is recognised at a glance across a kitchen.
const SIZES = { sm: 'size-10', md: 'size-14', lg: 'size-16', fill: 'aspect-4/3 w-full' };
const PX = { sm: 80, md: 112, lg: 128, fill: 640 };
const PY = { sm: 80, md: 112, lg: 128, fill: 480 };

/**
 * { menuItemId -> photo url } from the staff menu (cached, so it also works offline). Staff screens show a dish's photo beside
 * each order line: only the id is stored on the order, the picture always comes from the current menu.
 */
export function useDishPhotos() {
  const menu = useStaffMenu();
  return useMemo(() => {
    const photos = new Map();
    for (const item of menu.data?.items ?? []) if (item.image?.url) photos.set(String(item.id), item.image.url);
    return photos;
  }, [menu.data]);
}

/** A dish's photo (square, rounded) or, with no photo, a quiet tile with a plate icon. Decorative: the dish name is written next to it. */
export default function DishPhoto({ id, photos, src, size = 'md', round = false, className }) {
  const url = src ?? (id ? photos?.get(String(id)) : null);
  const box = cx('shrink-0 overflow-hidden bg-surface-2 ring-2 ring-surface', round ? 'rounded-full' : 'rounded-xl', SIZES[size], className);
  if (url) return <img src={thumbUrl(url, PX[size], PY[size])} alt="" width={PX[size]} height={PY[size]} loading="lazy" decoding="async" className={cx(box, 'object-cover')} />;
  return (
    <span aria-hidden="true" className={cx(box, 'flex items-center justify-center bg-surface-2 text-text-2')}>
      <UtensilsCrossed className={size === 'fill' ? 'size-8' : 'size-1/2'} />
    </span>
  );
}

/** The dishes of an order as overlapping round photos (one per distinct dish, the rest as "+N"): you know what was ordered before you open it. */
export function DishStack({ items, photos, max = 3 }) {
  const seen = new Set();
  const distinct = items.filter((i) => !seen.has(i.menuItemId) && seen.add(i.menuItemId));
  const shown = distinct.slice(0, max);
  const more = distinct.length - shown.length;
  return (
    <span aria-hidden="true" className="flex shrink-0 items-center -space-x-3">
      {shown.map((i) => (
        <DishPhoto key={i.menuItemId} id={i.menuItemId} photos={photos} size="sm" round />
      ))}
      {more > 0 && <span className="relative flex size-10 items-center justify-center rounded-full bg-surface-2 text-sm font-bold text-text-2 ring-2 ring-surface">+{more}</span>}
    </span>
  );
}
