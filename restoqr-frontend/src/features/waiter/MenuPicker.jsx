import { useMemo, useState } from 'react';
import { Ban, Plus, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Chip, EmptyState, IconTile, Illustration, Input, PriceTag } from '../../components/ui/index.js';
import { localName } from '../../lib/format.js';

const unit = (item, variant) => Math.max(0, item.price + (variant?.priceDelta ?? 0));

/**
 * Search + category filter + the items of the (cached) menu. Tapping an item, or one of its variants, calls
 * `onPick(item, variant?)`. Sold-out items are listed but cannot be picked (the server would refuse them).
 */
export default function MenuPicker({ menu, onPick }) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');

  const categories = useMemo(() => menu.categories.filter((c) => c.isActive), [menu.categories]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const active = new Set(categories.map((c) => c.id));
    return menu.items.filter(
      (i) =>
        i.isActive &&
        active.has(i.categoryId) &&
        (category === 'all' || i.categoryId === category) &&
        (!q || i.nameBn.toLowerCase().includes(q) || (i.nameEn ?? '').toLowerCase().includes(q)),
    );
  }, [menu.items, categories, category, query]);

  return (
    <div className="space-y-3">
      <Input type="search" size="lg" label={t('common.search')} placeholder={t('waiter.menu.searchPlaceholder')} value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="-m-1 overflow-x-auto p-1 no-scrollbar">
        <div role="group" aria-label={t('waiter.menu.categories')} className="flex gap-2">
          <Chip active={category === 'all'} onClick={() => setCategory('all')}>
            {t('waiter.menu.all')}
          </Chip>
          {categories.map((c) => (
            <Chip key={c.id} active={category === c.id} onClick={() => setCategory(c.id)}>
              {localName(c, lng)}
            </Chip>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState icon={Search} illustration={<Illustration name="search" />} title={t('common.noResults')} className="py-8" />
      ) : (
        <ul className="space-y-2">
          {visible.map((item) => (
            <li key={item.id} className="surface-flat overflow-hidden">
              {item.variants.length === 0 ? (
                <button
                  type="button"
                  disabled={!item.isAvailable}
                  onClick={() => onPick(item)}
                  className="flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left transition-ui hover:bg-brand-soft focus-visible:-outline-offset-2 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block type-subheading text-text">{localName(item, lng)}</span>
                    {!item.isAvailable && <SoldOut />}
                  </span>
                  <PriceTag paisa={item.price} />
                  <IconTile icon={Plus} tone="brand" />
                </button>
              ) : (
                <div className="px-3 py-3">
                  <div className="flex items-center gap-2">
                    <span className="flex-1 type-subheading text-text">{localName(item, lng)}</span>
                    {!item.isAvailable && <SoldOut />}
                  </div>
                  <div role="group" aria-label={localName(item, lng)} className="mt-2 flex flex-wrap gap-2">
                    {item.variants.map((v) => (
                      <Button key={v.id} variant="soft" size="lg" disabled={!item.isAvailable} onClick={() => onPick(item, v)}>
                        {v.name}
                        <PriceTag paisa={unit(item, v)} size="sm" />
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SoldOut() {
  const { t } = useTranslation();
  return (
    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-surface-2 px-3 py-1 text-sm font-medium text-text-2">
      <Ban aria-hidden="true" className="size-4" />
      {t('waiter.menu.soldOut')}
    </span>
  );
}
