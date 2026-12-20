import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Chip, ChipRow, PriceTag, toast } from '../../components/ui/index.js';
import { LIMITS } from '../../lib/pricing.js';
import { linesOf, useCartStore } from '../../stores/cartStore.js';
import { useCustomer } from './context.js';
import { DishIcon, PlusIcon } from './icons.jsx';
import { getLastOrderId } from './session.js';
import { descriptionLang, localDescription, localName, nameLang, thumbUrl, useOnline } from './util.js';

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

const EAGER_IMAGES = 4; // the first rows load at once (LCP); the rest wait until they are near the screen
const MAX_TAGS = 2; // the owner's free-text tags ("ঝাল", "নিরামিষ"): the first two fit on a phone row

function ItemRow({ item, index, inCart, onOpen }) {
  const { t, i18n } = useTranslation();
  const name = localName(item, i18n.language);
  const description = localDescription(item);
  const soldOut = !item.isAvailable;
  const tags = item.tags.slice(0, MAX_TAGS);
  return (
    <li className="scroll-mb-strip">
      <button
        type="button"
        disabled={soldOut}
        onClick={() => onOpen(item)}
        className="surface-card surface-interactive flex w-full items-start gap-3 p-3 text-left disabled:cursor-not-allowed"
      >
        <span className="flex min-h-28 min-w-0 flex-1 flex-col gap-1 py-1">
          <span lang={nameLang(item, i18n.language)} className={`break-words text-lg font-bold ${soldOut ? 'text-text-2' : 'text-text'}`}>
            {name}
          </span>
          {description && (
            <span lang={descriptionLang(i18n.language)} className="line-clamp-2 break-words text-sm text-text-2">
              {description}
            </span>
          )}
          {tags.length > 0 && (
            <span className="flex flex-wrap gap-1">
              {tags.map((tag) => (
                <span key={tag} className="rounded-full bg-brand-soft px-2 text-caption font-medium text-brand-soft-fg">
                  {tag}
                </span>
              ))}
            </span>
          )}
          <span className="mt-auto flex flex-wrap items-center gap-2 pt-1">
            <PriceTag paisa={item.price} tone={soldOut ? undefined : 'brand'} suffix={item.variants.length > 0 ? t('customer.menu.fromPrice') : undefined} />
            {soldOut && <span className="rounded-full bg-danger-bg px-2 text-sm font-medium text-danger">{t('customer.menu.soldOut')}</span>}
            {inCart > 0 && <span className="rounded-full bg-brand-soft-2 px-2 text-sm font-medium text-brand-soft-fg">{t('customer.menu.inCart', { count: inCart })}</span>}
          </span>
        </span>
        <span className="relative mb-3 block size-28 shrink-0">
          <span className={`block size-full overflow-hidden rounded-xl bg-gradient-soft ${soldOut ? 'opacity-60 grayscale' : ''}`}>
            {item.image ? (
              <img
                src={thumbUrl(item.image.url)}
                alt=""
                width={400}
                height={300}
                loading={index < EAGER_IMAGES ? 'eager' : 'lazy'}
                decoding="async"
                className="size-full object-cover"
              />
            ) : (
              <span aria-hidden="true" className="flex size-full items-center justify-center text-brand-soft-fg">
                <DishIcon className="size-10" />
              </span>
            )}
          </span>
          {!soldOut && (
            <span aria-hidden="true" className="absolute -bottom-3 left-1/2 flex size-11 -translate-x-1/2 items-center justify-center rounded-full bg-gradient-brand text-primary-text shadow-glow ring-4 ring-surface">
              <PlusIcon className="size-6" />
            </span>
          )}
        </span>
      </button>
    </li>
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

  useEffect(() => {
    const id = setTimeout(loadSheet, 1500); // warm the item-sheet chunk once the menu is on screen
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
  // Keep the highlighted chip in view in the sideways-scrolling row.
  useEffect(() => {
    document.getElementById(`chip-${currentCat}`)?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [currentCat]);

  return (
    <div className="flex flex-1 flex-col">
      {categories.length > 0 && (
        <nav aria-label={t('customer.menu.categories')} className="sticky top-0 z-header border-b border-border-soft bg-surface/90 px-4 py-1 backdrop-blur">
          <ChipRow>
            {categories.map((c) => (
              <Chip key={c.id} id={`chip-${c.id}`} active={currentCat === c.id} aria-pressed={undefined} aria-current={currentCat === c.id ? 'true' : undefined} onClick={() => jump(c.id)}>
                {localName(c, i18n.language)}
              </Chip>
            ))}
          </ChipRow>
        </nav>
      )}

      <div className="flex-1 space-y-6 p-4 pb-40">
        {(offline || !restaurant.ordersEnabled) && (
          <Suspense fallback={null}>
            <div className="space-y-2">
              <Notices offline={offline} ordersOff={!restaurant.ordersEnabled} />
            </div>
          </Suspense>
        )}

        {hasLastOrder && (
          <Suspense fallback={null}>
            <LastOrder tableId={table.id} />
          </Suspense>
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
              <ul className="space-y-4">
                {c.items.map((item, i) => (
                  <ItemRow key={item.id} item={item} index={firstIndex[c.id] + i} inCart={perItem.get(item.id) ?? 0} onOpen={setSelected} />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      {/* The strip floats over the list: it lets taps through except on its own buttons, and the list keeps bottom padding / scroll margin so a focused row is never hidden under it. */}
      <div className="pointer-events-none sticky bottom-0 z-sticky pb-safe">
        <div className="flex flex-col items-end gap-3 p-4">
          <Suspense fallback={null}>
            <CallButton type="waiter" className="pointer-events-auto rounded-full! shadow-lg" />
          </Suspense>
          {itemCount > 0 && (
            <Suspense fallback={null}>
              <CartBar to={`${base}/cart`} lines={lines} byId={byId} restaurant={restaurant} itemCount={itemCount} />
            </Suspense>
          )}
        </div>
      </div>

      {selected && (
        <Suspense fallback={null}>
          <ItemSheet item={selected} canOrder={canOrder} onAdd={add} onClose={() => setSelected(null)} />
        </Suspense>
      )}
    </div>
  );
}
