import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Ban, CircleCheck, Search, UtensilsCrossed } from 'lucide-react';
import { Badge, Banner, Button, Chip, EmptyState, IconTile, Illustration, Input, LoadingStatus, Sheet, Skeleton, Switch } from '../../components/ui/index.js';
import { errorMessage, isNetworkError } from '../../lib/errors.js';
import { localName } from '../../lib/format.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useSetSoldOut, useStockMenu } from './api.js';

/** One dish with its sold-out switch. The switch flips at once; a failure puts it back and toasts (useSetSoldOut). */
function StockRow({ item, name, online }) {
  const { t } = useTranslation();
  const setSoldOut = useSetSoldOut();
  return (
    <li>
      <Switch
        layout="row"
        checked={item.isAvailable}
        disabled={!online}
        busy={setSoldOut.isPending}
        onChange={(isAvailable) => setSoldOut.mutate({ id: item.id, isAvailable })}
        label={name}
        onLabel={t('kitchen.stock.available')}
        offLabel={t('kitchen.stock.soldOut')}
      />
    </li>
  );
}

/**
 * K1 "মেনুর আইটেম শেষ/আছে": the menu grouped by category, a search box, a "sold out only" filter and a switch per dish.
 * Only orderable dishes are listed (active item in an active category). Needs the server, so it is read-only offline.
 */
export default function StockDialog({ open, onClose }) {
  const { t, i18n } = useTranslation();
  const online = useOnline();
  const query = useStockMenu(open);
  const [search, setSearch] = useState('');
  const [onlySoldOut, setOnlySoldOut] = useState(false);

  const { groups, soldOutCount, total } = useMemo(() => {
    const data = query.data;
    if (!data) return { groups: [], soldOutCount: 0, total: 0 };
    const lng = i18n.language;
    const needle = search.trim().toLowerCase();
    const categories = data.categories.filter((c) => c.isActive !== false);
    const known = new Set(categories.map((c) => c.id));
    const items = data.items.filter((i) => i.isActive !== false && (known.has(i.categoryId) || !data.categories.some((c) => c.id === i.categoryId)));
    const matches = (i) => (!needle || i.nameBn.toLowerCase().includes(needle) || (i.nameEn ?? '').toLowerCase().includes(needle)) && (!onlySoldOut || !i.isAvailable);
    const sections = [...categories.map((c) => ({ id: c.id, title: localName(c, lng) })), { id: 'other', title: t('kitchen.stock.uncategorized') }];
    return {
      total: items.length,
      soldOutCount: items.filter((i) => !i.isAvailable).length,
      groups: sections
        .map((s) => ({ ...s, items: items.filter((i) => (known.has(i.categoryId) ? i.categoryId : 'other') === s.id && matches(i)) }))
        .filter((s) => s.items.length > 0),
    };
  }, [query.data, search, onlySoldOut, i18n.language, t]);

  return (
    <Sheet open={open} onClose={onClose} title={t('kitchen.stock.title')} variant="dialog" className="max-w-xl">
      <div className="space-y-4">
        {!online && <Banner tone="warning">{t('kitchen.stock.offline')}</Banner>}
        {query.isError && (
          <Banner tone={isNetworkError(query.error) ? 'warning' : 'danger'} action={<Button variant="secondary" onClick={() => query.refetch()}>{t('common.retry')}</Button>}>
            {errorMessage(t, query.error)}
          </Banner>
        )}

        <div className="surface-flat space-y-3 bg-surface-2 p-3">
          <Input type="search" size="lg" label={t('kitchen.stock.search')} value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" />
          <div className="flex flex-wrap items-center gap-3">
            <Chip icon={Ban} active={onlySoldOut} onClick={() => setOnlySoldOut((v) => !v)}>
              {t('kitchen.stock.onlySoldOut')}
            </Chip>
            {query.isSuccess && (
              <p data-testid="sold-out-count" className="inline-flex items-center gap-2 text-base font-medium text-text-2">
                {soldOutCount > 0 ? <Ban aria-hidden="true" className="size-5 text-danger" /> : <CircleCheck aria-hidden="true" className="size-5 text-success" />}
                {soldOutCount > 0 ? t('kitchen.stock.soldOutCount', { count: soldOutCount }) : t('kitchen.stock.noneSoldOut')}
              </p>
            )}
          </div>
        </div>

        {query.isPending && (
          <LoadingStatus className="space-y-3">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </LoadingStatus>
        )}

        {query.isSuccess && total === 0 && <EmptyState illustration={<Illustration name="plate" />} title={t('kitchen.stock.empty')} className="py-6" />}
        {query.isSuccess && total > 0 && groups.length === 0 && (
          <EmptyState icon={Search} illustration={<Illustration name="search" />} title={onlySoldOut && !search.trim() ? t('kitchen.stock.noneSoldOut') : t('common.noResults')} className="py-6" />
        )}

        {groups.map((g) => (
          <section key={g.id} aria-labelledby={`stock-cat-${g.id}`} className="space-y-2">
            <div className="flex items-center gap-3">
              <IconTile icon={UtensilsCrossed} size="sm" />
              <h3 id={`stock-cat-${g.id}`} className="type-heading flex-1">
                {g.title}
              </h3>
              <Badge tone="neutral" className="px-3 py-1 text-sm">
                {t('kitchen.stock.groupCount', { count: g.items.length })}
              </Badge>
            </div>
            <ul className="space-y-2">
              {g.items.map((item) => (
                <StockRow key={item.id} item={item} name={localName(item, i18n.language)} online={online} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
