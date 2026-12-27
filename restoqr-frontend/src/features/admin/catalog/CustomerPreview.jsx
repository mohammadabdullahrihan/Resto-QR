import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ExternalLink, UtensilsCrossed } from 'lucide-react';
import { BrandMark } from '../../../components/BrandLogo.jsx';
import { Banner, buttonClass, PriceTag, Sheet, Skeleton } from '../../../components/ui/index.js';
import { localName } from '../../../lib/format.js';
import { useCategories, useMenuItems, useRestaurantInfo, useTables } from './api.js';
import { publicAppOrigin, tableQrUrl } from './qr.js';
import Thumb from './Thumb.jsx';

// How many categories and dishes the phone shows: enough to feel like the real menu, short enough to fit one screen.
const MAX_CHIPS = 5;
const MAX_DISHES = 6;

/** One dish the way the customer's card draws it: a round photo, the name, the price. Read-only, nothing here can be tapped. */
function Dish({ item, lng }) {
  const { t } = useTranslation();
  const soldOut = !item.isAvailable;
  return (
    <li className="relative flex flex-col items-center gap-1 rounded-2xl border border-border-soft bg-surface px-2 pb-2 pt-10 text-center elevate-sm">
      <Thumb
        image={item.image}
        size={160}
        icon={UtensilsCrossed}
        tinted
        className={`absolute -top-6 left-1/2 size-16 -translate-x-1/2 rounded-full border-2 border-surface ${soldOut ? 'opacity-50' : ''}`}
      />
      {soldOut && <span className="absolute right-2 top-2 rounded-full bg-surface-2 px-2 text-xs font-medium text-text-2">{t('catalog.tables.previewSoldOut')}</span>}
      <span className={`line-clamp-2 break-words text-sm font-bold ${soldOut ? 'text-text-2' : 'text-text'}`}>{localName(item, lng)}</span>
      <PriceTag paisa={item.price} tone={soldOut ? undefined : 'brand'} size="sm" suffix={item.variants.length > 0 ? t('catalog.tables.previewFrom') : undefined} />
    </li>
  );
}

/** The phone: what a customer sees right after scanning a table's QR (header, category chips, the dishes). */
function Phone({ restaurant, table, categories, items }) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const shown = useMemo(() => {
    const live = items.filter((i) => i.isActive);
    const cats = categories.filter((c) => c.isActive && live.some((i) => i.categoryId === c.id));
    const first = cats[0];
    return { cats, dishes: first ? live.filter((i) => i.categoryId === first.id).slice(0, MAX_DISHES) : [] };
  }, [categories, items]);

  return (
    <div className="mx-auto w-72 rounded-3xl border-8 border-text bg-bg elevate-lg" role="img" aria-label={t('catalog.tables.previewPhoneLabel')}>
      <div aria-hidden="true" className="h-112 overflow-hidden rounded-2xl">
        <div className="rounded-b-3xl bg-surface px-3 pb-4 pt-3 elevate-soft">
          <div className="flex items-start gap-2">
            {restaurant.logo?.url ? (
              <img src={restaurant.logo.url} alt="" className="size-12 shrink-0 rounded-xl border border-border-soft bg-surface object-contain p-1" />
            ) : (
              <BrandMark size="md" className="rounded-xl" />
            )}
            <div className="min-w-0 flex-1">
              <p className="break-words text-base font-bold">{restaurant.name}</p>
              <span className="mt-1 inline-flex rounded-full bg-brand-soft px-2 text-xs font-medium text-brand-soft-fg ring-1 ring-brand-edge">
                {t('catalog.tables.previewTable', { label: table.label })}
              </span>
            </div>
          </div>
        </div>
        <div className="flex gap-2 overflow-hidden px-3 py-2">
          {shown.cats.slice(0, MAX_CHIPS).map((c, i) => (
            <span key={c.id} className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${i === 0 ? 'bg-primary text-primary-text' : 'bg-surface-2 text-text-2'}`}>
              {localName({ nameBn: c.nameBn, nameEn: c.nameEn }, lng)}
            </span>
          ))}
        </div>
        {shown.dishes.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-text-2">{t('catalog.tables.previewEmpty')}</p>
        ) : (
          <ul className="grid grid-cols-2 gap-x-2 gap-y-8 px-3 pb-3 pt-8">
            {shown.dishes.map((item) => (
              <Dish key={item.id} item={item} lng={lng} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/**
 * "What will my customer see?": a read-only picture of the menu the QR opens, drawn from the owner's real data (the same
 * photos, names and prices). It is a drawing, not the live page, so nothing in it can place an order; the button next to it
 * opens the real page for a real trial run.
 */
export default function CustomerPreview({ open, onClose }) {
  const { t } = useTranslation();
  const restaurant = useRestaurantInfo();
  const categories = useCategories();
  const items = useMenuItems();
  const tables = useTables();
  const table = tables.data?.find((x) => x.isActive && x.qrToken);
  const loading = restaurant.isPending || categories.isPending || items.isPending || tables.isPending;
  const ready = restaurant.data && categories.data && items.data && table;
  const realUrl = ready && restaurant.data.slug ? tableQrUrl(restaurant.data.slug, table.qrToken, publicAppOrigin()) : null;

  return (
    <Sheet open={open} exit onClose={onClose} title={t('catalog.tables.previewTitle')} variant="dialog">
      <div className="space-y-4">
        <p className="text-sm text-text-2">{t('catalog.tables.previewLead')}</p>
        {loading ? (
          <Skeleton className="mx-auto h-112 w-72 rounded-3xl" />
        ) : !ready ? (
          <Banner tone="info">{t('catalog.tables.previewNeedsTable')}</Banner>
        ) : (
          <>
            <Phone restaurant={restaurant.data} table={table} categories={categories.data} items={items.data} />
            <Banner tone="info">
              {t('catalog.tables.previewNote')}
            </Banner>
            {realUrl && (
              <a href={realUrl} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: 'secondary', className: 'w-full' })}>
                <ExternalLink aria-hidden="true" className="size-5" />
                {t('catalog.tables.previewOpenReal')}
              </a>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
