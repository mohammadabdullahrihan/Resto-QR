import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Money } from '../../components/ui/index.js';
import { BagIcon, ChevronIcon } from './icons.jsx';
import Plate from './Plate.jsx';
import { estimate, resolveLine } from './util.js';

/**
 * The floating cart pill: item count, estimated total and the way to the cart. The whole bar is the link (one big target).
 * Its own chunk: it only exists once something is in the cart, so it stays out of the first load.
 */
export default function CartBar({ to, lines, byId, restaurant, itemCount }) {
  const { t } = useTranslation();
  const totals = useMemo(() => estimate(lines.map((l) => resolveLine(l, byId)), restaurant), [lines, byId, restaurant]);
  // The first dishes in the cart, as photos (a bag icon when nothing in the cart has one).
  const photos = [...new Set(lines.map((l) => byId.get(l.menuItemId)).filter((i) => i?.image))].slice(0, 3);
  return (
    <Link
      to={to}
      className="pointer-events-auto flex min-h-16 w-full items-center gap-3 rounded-3xl bg-primary p-2 pr-3 text-primary-text elevate-lg transition-ui hover:bg-primary-hover active:translate-y-px motion-safe:animate-sheet-in"
    >
      <span aria-hidden="true" className="relative flex h-12 shrink-0 items-center rounded-2xl bg-primary-text/15 px-2">
        <span key={itemCount} className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-text px-1 text-caption font-bold tabular-nums text-primary motion-safe:animate-pop-in">{itemCount}</span>
        {photos.length > 0 ? (
          <span className="flex -space-x-3">
            {photos.map((item) => (
              <Plate key={item.id} item={item} edge="border-2" className="size-9" />
            ))}
          </span>
        ) : (
          <BagIcon className="size-6" />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm">{t('customer.menu.itemCount', { count: itemCount })}</span>
        {totals && <Money paisa={totals.total} className="text-lg font-bold" />}
      </span>
      <span className="flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-primary-text pl-4 pr-2 text-base font-bold text-primary">
        {t('customer.menu.viewCart')}
        <ChevronIcon className="size-5" />
      </span>
    </Link>
  );
}
