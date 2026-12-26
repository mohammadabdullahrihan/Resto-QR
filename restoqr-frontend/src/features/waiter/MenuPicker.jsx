import { useMemo, useState } from 'react';
import { Ban, Plus, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Chip, EmptyState, IconTile, Illustration, Input, PriceTag } from '../../components/ui/index.js';
import { localName } from '../../lib/format.js';
import DishPhoto from '../../components/staff/DishPhoto.jsx';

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
        <ul className="grid grid-cols-2 gap-3">
          {visible.map((item) => (
            <li key={item.id} className="surface-flat flex flex-col overflow-hidden">
              {item.variants.length === 0 ? (
                <button
                  type="button"
                  disabled={!item.isAvailable}
                  onClick={() => onPick(item)}
                  className="flex h-full w-full flex-col text-left transition-ui hover:bg-surface-2 focus-visible:-outline-offset-2 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
                >
                  <DishPhoto src={item.image?.url} size="fill" className="rounded-none ring-0" />
                  <span className="flex flex-1 flex-col gap-2 p-3">
                    <span className="line-clamp-2 type-subheading text-text">{localName(item, lng)}</span>
                    {!item.isAvailable && <SoldOut />}
                    <span className="mt-auto flex items-center justify-between gap-2">
                      <PriceTag paisa={item.price} />
                      <IconTile icon={Plus} />
                    </span>
                  </span>
                </button>
              ) : (
                <div className="flex h-full flex-col">
                  <DishPhoto src={item.image?.url} size="fill" className="rounded-none ring-0" />
                  <div className="flex flex-1 flex-col gap-2 p-3">
                    <span className="line-clamp-2 type-subheading text-text">{localName(item, lng)}</span>
                    {!item.isAvailable && <SoldOut />}
                    <div role="group" aria-label={localName(item, lng)} className="mt-auto grid gap-2">
                      {item.variants.map((v) => (
                        <Button key={v.id} variant="soft" size="lg" className="w-full justify-between" disabled={!item.isAvailable} onClick={() => onPick(item, v)}>
                          {v.name}
                          <PriceTag paisa={unit(item, v)} size="sm" />
                        </Button>
                      ))}
                    </div>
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
