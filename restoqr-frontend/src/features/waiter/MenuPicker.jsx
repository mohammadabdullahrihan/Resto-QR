import { useMemo, useState } from 'react';
import { Ban, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, cx, EmptyState, Input, Money } from '../../components/ui/index.js';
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

  const chip = (selected) =>
    cx(
      'inline-flex min-h-12 shrink-0 items-center rounded-md border px-4 text-base font-medium',
      selected ? 'border-primary bg-surface-2 text-text' : 'border-border-strong bg-surface text-text-2 hover:bg-surface-2',
    );

  return (
    <div className="space-y-3">
      <Input type="search" size="lg" label={t('common.search')} placeholder={t('waiter.menu.searchPlaceholder')} value={query} onChange={(e) => setQuery(e.target.value)} />
      <div role="group" aria-label={t('waiter.menu.categories')} className="flex gap-2 overflow-x-auto pb-1">
        <button type="button" aria-pressed={category === 'all'} className={chip(category === 'all')} onClick={() => setCategory('all')}>
          {t('waiter.menu.all')}
        </button>
        {categories.map((c) => (
          <button key={c.id} type="button" aria-pressed={category === c.id} className={chip(category === c.id)} onClick={() => setCategory(c.id)}>
            {localName(c, lng)}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState title={t('common.noResults')} />
      ) : (
        <ul className="space-y-2">
          {visible.map((item) => (
            <li key={item.id} className="rounded-lg border border-border bg-surface">
              {item.variants.length === 0 ? (
                <button
                  type="button"
                  disabled={!item.isAvailable}
                  onClick={() => onPick(item)}
                  className="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="flex-1 text-base font-medium">{localName(item, lng)}</span>
                  {!item.isAvailable && <SoldOut />}
                  <Money paisa={item.price} className="text-text-2" />
                  <Plus aria-hidden="true" className="size-5 text-primary" />
                </button>
              ) : (
                <div className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span className="flex-1 text-base font-medium">{localName(item, lng)}</span>
                    {!item.isAvailable && <SoldOut />}
                  </div>
                  <div role="group" aria-label={localName(item, lng)} className="mt-2 flex flex-wrap gap-2">
                    {item.variants.map((v) => (
                      <Button key={v.id} variant="secondary" size="lg" disabled={!item.isAvailable} onClick={() => onPick(item, v)}>
                        {v.name}
                        <Money paisa={unit(item, v)} className="text-text-2" />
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
    <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 text-sm font-medium text-text-2">
      <Ban aria-hidden="true" className="size-4" />
      {t('waiter.menu.soldOut')}
    </span>
  );
}
