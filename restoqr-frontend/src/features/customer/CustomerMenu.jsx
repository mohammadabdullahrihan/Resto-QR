import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Chip, ChipRow, LoadingStatus, PriceTag, Skeleton, buttonClass, toast } from '../../components/ui/index.js';
import { LIMITS } from '../../lib/pricing.js';
import { linesOf, useCartStore } from '../../stores/cartStore.js';
import { useCustomer } from './context.js';
import { PlusIcon } from './icons.jsx';
import { getLastOrderId } from './session.js';
import Plate from './Plate.jsx';
import Quiet from './Quiet.jsx';
import { descriptionLang, localDescription, localName, nameLang, useOnline, usePageTitle } from './util.js';

// The sheet is only needed after the first tap, so it is its own chunk (loaded in the background once the menu is up).
const loadSheet = () => import('./ItemSheet.jsx');
// Everything that is not the menu itself loads after it is on screen (keeps the first load small): the floating call button,
// the cart pill (only once something is in the cart), the status banners and the "your order" shortcut.
const CallButton = lazy(() => import('./CallButton.jsx'));
const CartBar = lazy(() => import('./CartBar.jsx'));
const Notices = lazy(() => import('./Notices.jsx'));
const LastOrder = lazy(() => import('./LastOrder.jsx'));
const ItemSheet = lazy(loadSheet);
const EmptyMenu = lazy(() => import('./EmptyMenu.jsx'));
const InstallCard = lazy(() => import('./InstallCard.jsx')); // "Keep it as an app" (D99); its chunk is fetched only on browsers that can install

const EAGER_IMAGES = 4; // the first rows load at once (LCP); the rest wait until they are near the screen

// Photo-led card (the home hero's language): a round dish photo breaks out over the top edge, then name, price and the round add button.
// Two cards per row; a sold-out dish keeps its photo (dimmed, with the "শেষ" tag over it) so the customer still sees what it was.
function ItemCard({ item, index, inCart, onOpen }) {
  const { t, i18n } = useTranslation();
  const soldOut = !item.isAvailable;
  const description = localDescription(item);
  const tags = item.tags.slice(0, 2); // the owner's free-text tags ("ঝাল", "নিরামিষ"): the first two fit on a card
  return (
    <li className="scroll-mb-strip flex">
      <button
        type="button"
        disabled={soldOut}
        onClick={() => onOpen(item)}
        className={`dish-card ${inCart > 0 ? 'border-primary ring-2 ring-primary' : ''}`}
      >
        <Plate item={item} w={400} h={300} eager={index < EAGER_IMAGES} dim={soldOut} className="absolute -top-10 left-1/2 size-24 -translate-x-1/2" />
        {soldOut && <span className="dish-soldout">{t('customer.menu.soldOut')}</span>}
        <span lang={nameLang(item, i18n.language)} className={`line-clamp-2 break-words text-base font-bold ${soldOut ? 'text-text-2' : 'text-text'}`}>
          {localName(item, i18n.language)}
        </span>
        {description && (
          <span lang={descriptionLang(i18n.language)} className="line-clamp-2 break-words text-sm text-text-2">
            {description}
          </span>
        )}
        {tags.length > 0 && (
          <span className="flex flex-wrap justify-center gap-1">
            {tags.map((tag) => (
              <span key={tag} className="dish-tag">
                {tag}
              </span>
            ))}
          </span>
        )}
        <span className="mt-auto flex w-full items-end justify-between gap-1 pt-2 text-left">
          <PriceTag paisa={item.price} tone={soldOut ? undefined : 'brand'} suffix={item.variants.length > 0 ? t('customer.menu.fromPrice') : undefined} />
          {!soldOut && (
            <>
              {inCart > 0 && <span className="sr-only">{t('customer.menu.inCart', { count: inCart })}</span>}
              <span key={inCart} aria-hidden="true" className={inCart ? 'dish-add motion-safe:animate-pop-in' : 'dish-add'}>
                {inCart || <PlusIcon className="size-6" />}
              </span>
            </>
          )}
        </span>
      </button>
    </li>
  );
}

/** What the item sheet looks like while its chunk loads (only the first tap before the background load has finished). */
function SheetSkeleton() {
  return (
    <div className="fixed inset-0 z-scrim flex items-end justify-center bg-overlay">
      <LoadingStatus className="w-full max-w-lg space-y-4 rounded-t-3xl bg-surface p-5 pb-8 motion-safe:animate-sheet-in">
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="aspect-4/3 w-full rounded-3xl" />
        <Skeleton className="h-8 w-1/3" />
        <Skeleton className="h-12 w-full rounded-xl" />
      </LoadingStatus>
    </div>
  );
}

export default function CustomerMenu() {
  const { t, i18n } = useTranslation();
  const { base, restaurant, table, categories, byId, fromCache } = useCustomer();
  const online = useOnline();
  const lines = useCartStore(linesOf(table.id));
  const [selected, setSelected] = useState(null);
  const [activeCat, setActiveCat] = useState(null);
  const [hasLastOrder] = useState(() => Boolean(getLastOrderId(table.id)));
  usePageTitle(null, restaurant.name);

  useEffect(() => {
    const id = setTimeout(() => loadSheet().catch(() => {}), 1500); // warm the item-sheet chunk once the menu is on screen (no signal: nothing to report)
    return () => clearTimeout(id);
  }, []);

  const offline = fromCache || !online;
  const canOrder = restaurant.ordersEnabled && !offline;
  const itemCount = lines.reduce((n, l) => n + l.qty, 0);
  // Position of each category's first item in the whole menu: only the first rows load their images eagerly.
  const firstIndex = useMemo(() => {
    const out = {};
    categories.reduce((n, c) => {
      out[c.id] = n;
      return n + c.items.length;
    }, 0);
    return out;
  }, [categories]);
  const perItem = useMemo(() => {
    const m = new Map();
    for (const l of lines) m.set(l.menuItemId, (m.get(l.menuItemId) ?? 0) + l.qty);
    return m;
  }, [lines]);

  function add(line) {
    if (!useCartStore.getState().add(line)) {
      toast.error(t('customer.cart.full', { count: LIMITS.maxLines }));
      return;
    }
    // Short on purpose: the toast sits over the "view cart" bar, and the chip on the dish plus the bar already confirm the add.
    toast.success(t('customer.item.added'), { duration: 1800 });
    setSelected(null);
  }

  // The highlighted chip follows the section under the top of the screen while scrolling (and a tap on a chip jumps there).
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActiveCat(e.target.id.slice(4));
      },
      { rootMargin: '-20% 0px -75% 0px' },
    );
    for (const c of categories) {
      const el = document.getElementById(`cat-${c.id}`);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [categories]);

  function jump(id) {
    setActiveCat(id);
    document.getElementById(`cat-${id}`)?.scrollIntoView?.({ block: 'start' });
  }

  const currentCat = activeCat ?? categories[0]?.id;
  // Keep the highlighted chip in view in the sideways-scrolling row. (Scrolling the row itself, not scrollIntoView: that would also move
  // the keyboard's starting point onto the chip, so the first Tab on a fresh page would skip the skip link and the language button.)
  useEffect(() => {
    const chip = document.getElementById(`chip-${currentCat}`);
    const row = chip?.parentElement;
    if (!row?.scrollTo) return;
    row.scrollTo({ left: row.scrollLeft + chip.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - chip.offsetWidth) / 2 });
  }, [currentCat]);

  return (
    <div className="flex flex-1 flex-col">
      {categories.length > 0 && (
        <nav aria-label={t('customer.menu.categories')} className="sticky top-0 z-header bg-bg px-4 py-2">
          <ChipRow>
            {categories.map((c) => (
              <Chip key={c.id} id={`chip-${c.id}`} active={currentCat === c.id} aria-pressed={undefined} aria-current={currentCat === c.id ? 'true' : undefined} className="pl-1" onClick={() => jump(c.id)}>
                <Plate item={c.items.find((i) => i.image)} w={80} h={80} edge="border-2" className="size-8" />
                {localName(c, i18n.language)}
              </Chip>
            ))}
          </ChipRow>
        </nav>
      )}

      <div className="flex-1 space-y-6 p-4 pb-40">
        {(offline || !restaurant.ordersEnabled) && (
          <Quiet>
            <Suspense fallback={null}>
              <div className="space-y-2">
                <Notices offline={offline} ordersOff={!restaurant.ordersEnabled} />
              </div>
            </Suspense>
          </Quiet>
        )}

        {hasLastOrder && (
          <Quiet>
            <Suspense fallback={<Skeleton className="h-16 w-full rounded-3xl" />}>
              <LastOrder tableId={table.id} />
            </Suspense>
          </Quiet>
        )}

        {categories.length === 0 ? (
          <Suspense fallback={null}>
            <EmptyMenu />
          </Suspense>
        ) : (
          categories.map((c) => (
            <section key={c.id} id={`cat-${c.id}`} aria-labelledby={`cat-h-${c.id}`} className="scroll-mt-0">
              <h2 id={`cat-h-${c.id}`} className="mb-3 flex items-center gap-2 type-heading">
                <span aria-hidden="true" className="h-6 w-1 rounded-full bg-primary" />
                {localName(c, i18n.language)}
              </h2>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-3">
                {c.items.map((item, i) => (
                  <ItemCard key={item.id} item={item} index={firstIndex[c.id] + i} inCart={perItem.get(item.id) ?? 0} onOpen={setSelected} />
                ))}
              </ul>
            </section>
          ))
        )}

        {/* A new guest who scanned with the phone's camera is offered the guest app here, below the dishes (D99). Only Chromium browsers can install:
            elsewhere nothing is fetched. The card itself stays hidden until the browser has made its offer. */}
        {'onbeforeinstallprompt' in window && (
          <Quiet>
            <Suspense fallback={null}>
              <InstallCard />
            </Suspense>
          </Quiet>
        )}
      </div>

      {/* The strip floats over the list: it lets taps through except on its own buttons, and the list keeps bottom padding / scroll margin so a focused row is never hidden under it. */}
      <div className="pointer-events-none sticky bottom-0 z-sticky pb-safe">
        <div className="flex flex-col items-end gap-3 p-4">
          {table.kind !== 'takeaway' && (
            <Quiet>
              <Suspense fallback={<Skeleton className="h-11 w-40 rounded-full" />}>
                <CallButton type="waiter" className="pointer-events-auto rounded-full! elevate-lg" />
              </Suspense>
            </Quiet>
          )}
          {itemCount > 0 && (
            // If the cart bar's chunk cannot load, a plain link still gets the customer to their cart.
            <Quiet
              fallback={
                <Link to={`${base}/cart`} className={buttonClass({ size: 'lg', className: 'pointer-events-auto w-full' })}>
                  {t('customer.menu.viewCart')}
                </Link>
              }
            >
              <Suspense fallback={<Skeleton className="h-16 w-full rounded-3xl" />}>
                <CartBar to={`${base}/cart`} lines={lines} byId={byId} restaurant={restaurant} itemCount={itemCount} />
              </Suspense>
            </Quiet>
          )}
        </div>
      </div>

      {selected && (
        <Quiet
          onError={() => {
            setSelected(null);
            toast.error(t('errors.NETWORK'));
          }}
        >
          <Suspense fallback={<SheetSkeleton />}>
            <ItemSheet item={selected} canOrder={canOrder} onAdd={add} onClose={() => setSelected(null)} />
          </Suspense>
        </Quiet>
      )}
    </div>
  );
}
