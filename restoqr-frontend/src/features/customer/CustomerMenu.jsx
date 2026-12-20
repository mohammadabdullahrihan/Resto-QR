import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Utensils, WifiOff, Ban } from 'lucide-react';
import { Banner, Card, EmptyState, Money, StatusChip, buttonClass, toast } from '../../components/ui/index.js';
import { errorCode } from '../../lib/errors.js';
import { LIMITS } from '../../lib/pricing.js';
import { linesOf, useCartStore } from '../../stores/cartStore.js';
import { useLastOrder } from './api.js';
import { useCustomer } from './context.js';
import { clearLastOrderId, getLastOrderId } from './session.js';
import { descriptionLang, estimate, localDescription, localName, nameLang, resolveLine, thumbUrl, useOnline } from './util.js';

// The sheet is only needed after the first tap, so it is its own chunk (loaded in the background once the menu is up).
const loadSheet = () => import('./ItemSheet.jsx');
// The floating call button is secondary UI: it loads after the menu is on screen (keeps the first load small).
const CallButton = lazy(() => import('./CallButton.jsx'));
const ItemSheet = lazy(loadSheet);

const EAGER_IMAGES = 4; // the first rows load at once (LCP); the rest wait until they are near the screen

function ItemRow({ item, index, inCart, onOpen }) {
  const { t, i18n } = useTranslation();
  const name = localName(item, i18n.language);
  const description = localDescription(item);
  const soldOut = !item.isAvailable;
  return (
    <li className="scroll-mb-strip">
      <Card as="button" type="button" interactive disabled={soldOut} className="disabled:cursor-not-allowed" onClick={() => onOpen(item)}>
        <span className="flex items-start gap-3">
          {item.image && (
            <span className="block aspect-4/3 w-24 shrink-0 overflow-hidden rounded-md bg-surface-2">
              <img
                src={thumbUrl(item.image.url)}
                alt=""
                width={400}
                height={300}
                loading={index < EAGER_IMAGES ? 'eager' : 'lazy'}
                decoding="async"
                className="size-full object-cover"
              />
            </span>
          )}
          <span className="block min-w-0 flex-1">
            <span lang={nameLang(item, i18n.language)} className="block break-words text-lg font-medium">
              {name}
            </span>
            {description && (
              <span lang={descriptionLang(i18n.language)} className="line-clamp-2 block break-words text-sm text-text-2">
                {description}
              </span>
            )}
            <span className="mt-1 flex flex-wrap items-center gap-2">
              <Money paisa={item.price} className="text-base font-bold" />
              {item.variants.length > 0 && <span className="text-sm text-text-2">{t('customer.menu.fromPrice')}</span>}
              {soldOut && <span className="rounded-full bg-surface-2 px-3 py-1 text-sm font-medium text-text">{t('customer.menu.soldOut')}</span>}
              {inCart > 0 && <span className="rounded-full bg-info-bg px-3 py-1 text-sm font-medium text-info">{t('customer.menu.inCart', { count: inCart })}</span>}
            </span>
          </span>
        </span>
      </Card>
    </li>
  );
}

/** "Your order" shortcut to the last order placed from this phone (tracking is a separate page and the menu is the home). */
function LastOrder({ tableId }) {
  const { t } = useTranslation();
  const { base } = useCustomer();
  const [id] = useState(() => getLastOrderId(tableId));
  const { data: order, error } = useLastOrder(id);
  useEffect(() => {
    // The order is gone (or was never this table's): forget it.
    if (error && errorCode(error) === 'NOT_FOUND') clearLastOrderId(tableId);
  }, [error, tableId]);
  if (!order || order.status === 'paid' || order.status === 'cancelled') return null;
  return (
    <Card as={Link} to={`${base}/order/${order.id}`} interactive>
      <span className="flex flex-wrap items-center gap-2">
        <span className="flex-1 text-base font-medium">{t('customer.menu.lastOrder', { no: order.orderNo })}</span>
        <StatusChip status={order.status} />
      </span>
    </Card>
  );
}

export default function CustomerMenu() {
  const { t, i18n } = useTranslation();
  const { base, restaurant, table, categories, byId, fromCache } = useCustomer();
  const online = useOnline();
  const lines = useCartStore(linesOf(table.id));
  const [selected, setSelected] = useState(null);
  const [activeCat, setActiveCat] = useState(null);

  useEffect(() => {
    const id = setTimeout(loadSheet, 1500); // warm the item-sheet chunk once the menu is on screen
    return () => clearTimeout(id);
  }, []);

  const offline = fromCache || !online;
  const canOrder = restaurant.ordersEnabled && !offline;
  const resolved = useMemo(() => lines.map((l) => resolveLine(l, byId)), [lines, byId]);
  const totals = estimate(resolved, restaurant);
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

  function jump(id) {
    setActiveCat(id);
    document.getElementById(`cat-${id}`)?.scrollIntoView?.({ block: 'start' });
  }

  return (
    <div className="flex flex-1 flex-col">
      {categories.length > 0 && (
        <nav aria-label={t('customer.menu.categories')} className="sticky top-customer-header z-header border-b border-border bg-surface">
          {/* -my-1 py-2: the scroller clips its own overflow, so it carries extra padding for the focus ring (no horizontal bleed: that would scroll the page) */}
          <ul className="-my-1 flex gap-2 overflow-x-auto px-4 py-2">
            {categories.map((c) => (
              <li key={c.id} className="shrink-0">
                <button
                  type="button"
                  aria-current={activeCat === c.id ? 'true' : undefined}
                  onClick={() => jump(c.id)}
                  className={`h-11 rounded-full border px-4 text-base font-medium ${activeCat === c.id ? 'border-primary bg-primary text-primary-text' : 'border-border-strong bg-surface text-text hover:bg-surface-2'}`}
                >
                  {localName(c, i18n.language)}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <div className="flex-1 space-y-4 p-4 pb-strip">
        {offline && (
          <Banner tone="warning">
            <span className="flex items-start gap-2">
              <WifiOff aria-hidden="true" className="mt-1 size-4 shrink-0" />
              {t('customer.menu.offline')}
            </span>
          </Banner>
        )}
        {!restaurant.ordersEnabled && (
          <Banner tone="warning">
            <span className="flex items-start gap-2">
              <Ban aria-hidden="true" className="mt-1 size-4 shrink-0" />
              {t('customer.menu.ordersOff')}
            </span>
          </Banner>
        )}

        <LastOrder tableId={table.id} />

        {categories.length === 0 ? (
          <EmptyState icon={Utensils} title={t('customer.menu.empty')} body={t('customer.menu.emptyHint')} />
        ) : (
          categories.map((c) => (
            <section key={c.id} id={`cat-${c.id}`} aria-labelledby={`cat-h-${c.id}`} className="scroll-mt-chips">
              <h2 id={`cat-h-${c.id}`} className="mb-2 text-xl font-bold">
                {localName(c, i18n.language)}
              </h2>
              <ul className="space-y-3">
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
        <div className="flex flex-col items-end gap-2 p-4">
          <Suspense fallback={null}>
            <CallButton type="waiter" className="pointer-events-auto elevate-md" />
          </Suspense>
          {itemCount > 0 && (
            <Link to={`${base}/cart`} className={buttonClass({ size: 'lg', className: 'pointer-events-auto w-full justify-between elevate-md' })}>
              <span>{t('customer.menu.viewCart')}</span>
              <span className="flex items-center gap-2">
                {totals && <Money paisa={totals.total} />}
                <span>{t('customer.menu.itemCount', { count: itemCount })}</span>
              </span>
            </Link>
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
