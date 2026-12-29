import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, EyeOff, ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge, Banner, Button, buttonClass, Card, ConfirmDialog, cx, EmptyState, Illustration, PriceTag, Switch, toast } from '../../../components/ui/index.js';
import PageHeader from '../../../components/PageHeader.jsx';
import { AnimatedList, ListItem } from '../../../components/staff/AnimatedList.jsx';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { MenuSkeleton } from '../../../components/staff/Skeletons.jsx';
import { errorMessage } from '../../../lib/errors.js';
import { useOnline } from '../../../lib/syncQueue.js';
import { useCategories, useDeleteItem, useMenuItems, useReorderCategories, useSaveCategory, useSetAvailability } from './api.js';
import CategorySheet from './CategorySheet.jsx';
import Thumb from './Thumb.jsx';

const LOW_STOCK = 5; // at or below this many left the count is shown in the warning tone
import { CategoryCover } from '../tiles.jsx';

/** The dish photo, or a clear tinted tile that links to the editor where a photo can be added. */
function ItemPhoto({ item }) {
  const { t } = useTranslation();
  if (item.image?.url) return <Thumb image={item.image} size={240} className={cx('size-20 rounded-2xl ring-2 ring-surface sm:size-24', !item.isAvailable && 'opacity-60')} />;
  return (
    <Link
      to={`/admin/menu/items/${item.id}`}
      aria-label={t('catalog.items.addPhotoFor', { name: item.nameBn })}
      className="flex size-20 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-brand-edge bg-brand-soft p-1 text-center text-caption text-brand-soft-fg transition-ui hover:bg-brand-soft-2 sm:size-24"
    >
      <ImagePlus aria-hidden="true" className="size-6" strokeWidth={1.75} />
      <span aria-hidden="true" className="line-clamp-2 leading-4">
        {t('catalog.items.addPhoto')}
      </span>
    </Link>
  );
}

function ItemRow({ item, index, online, onDelete }) {
  const { t } = useTranslation();
  const setAvailability = useSetAvailability();
  return (
    <ListItem index={index}>
      <SoftCard bare>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-surface p-3">
          <ItemPhoto item={item} />
          <div className="min-w-0 flex-1 basis-40">
            <Link to={`/admin/menu/items/${item.id}`} className="block line-clamp-2 min-h-11 content-center break-words type-subheading text-text hover:text-primary hover:underline">
              {item.nameBn}
            </Link>
            <p className="mt-1 flex flex-wrap items-center gap-2">
              <PriceTag paisa={item.price} size="md" />
              {!item.isAvailable && <Badge tone="warning">{t('catalog.items.soldOut')}</Badge>}
              {item.stockQty != null && item.stockQty > 0 && <Badge tone={item.stockQty <= LOW_STOCK ? 'warning' : 'neutral'}>{t('catalog.items.stock', { count: item.stockQty })}</Badge>}
              {!item.isActive && (
                <Badge icon={EyeOff} tone="neutral">
                  {t('catalog.items.hidden')}
                </Badge>
              )}
            </p>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <Switch
              checked={item.isAvailable}
              disabled={!online}
              busy={setAvailability.isPending}
              onChange={(isAvailable) => setAvailability.mutate({ id: item.id, isAvailable })}
              label={t('catalog.items.availabilityName', { name: item.nameBn })}
              hideLabel
              onLabel={t('catalog.items.available')}
              offLabel={t('catalog.items.soldOut')}
            />
            <Link to={`/admin/menu/items/${item.id}`} aria-label={t('catalog.items.editFor', { name: item.nameBn })} className={buttonClass({ variant: 'ghost', icon: true })}>
              <Pencil aria-hidden="true" className="size-5" />
            </Link>
            <Button variant="ghost" icon disabled={!online} aria-label={t('catalog.items.delete', { name: item.nameBn })} onClick={() => onDelete(item)}>
              <Trash2 aria-hidden="true" className="size-5" />
            </Button>
          </div>
        </div>
      </SoftCard>
    </ListItem>
  );
}

function CategoryRow({ category, items, count, selected, index, total, online, busy, onSelect, onMove, onEdit }) {
  const { t } = useTranslation();
  const save = useSaveCategory();
  return (
    <li className="relative w-64 shrink-0 lg:w-auto">
      <SoftCard bare className="h-full">
        <div className={cx('h-full rounded-2xl border-2 p-2', selected ? 'border-primary bg-brand-soft' : 'border-transparent bg-surface')}>
          <button
            type="button"
            aria-current={selected ? 'true' : undefined}
            onClick={() => onSelect(category.id)}
            className="flex min-h-14 w-full items-center gap-3 rounded-xl p-1 text-left transition-ui hover:bg-surface-2"
          >
            <CategoryCover items={items} size="sm" />
            <span className="min-w-0 flex-1">
              <span className={cx('block line-clamp-2 break-words text-base', selected ? 'font-bold text-text' : 'font-medium text-text')}>{category.nameBn}</span>
              <span className="block text-sm tabular-nums text-text-2">{t('catalog.menu.itemCount', { count })}</span>
            </span>
          </button>
          {/* On a phone only the selected category shows its controls, so the strip stays short; from lg every category has them. */}
          <div className={cx('mt-1 flex-wrap items-center gap-1 border-t border-border-soft pt-1', selected ? 'flex' : 'hidden lg:flex')}>
            <Button
              variant="ghost"
              icon
              disabled={!online || busy || index === 0}
              aria-label={t('catalog.menu.moveUp', { name: category.nameBn })}
              onClick={() => onMove(category.id, -1)}
            >
              <ArrowUp aria-hidden="true" className="size-5" />
            </Button>
            <Button
              variant="ghost"
              icon
              disabled={!online || busy || index === total - 1}
              aria-label={t('catalog.menu.moveDown', { name: category.nameBn })}
              onClick={() => onMove(category.id, 1)}
            >
              <ArrowDown aria-hidden="true" className="size-5" />
            </Button>
            <Button variant="ghost" icon disabled={!online} aria-label={t('catalog.menu.editCategory', { name: category.nameBn })} onClick={() => onEdit(category)}>
              <Pencil aria-hidden="true" className="size-5" />
            </Button>
            <Switch
              className="ml-auto"
              checked={category.isActive}
              disabled={!online}
              busy={save.isPending}
              onChange={(isActive) => save.mutate({ id: category.id, isActive }, { onError: (err) => toast.error(errorMessage(t, err)) })}
              label={t('catalog.menu.categoryActiveName', { name: category.nameBn })}
              hideLabel
            />
          </div>
        </div>
      </SoftCard>
    </li>
  );
}

/** A1 /admin/menu: categories on the left, the selected category's items on the right. */
export default function MenuPage() {
  const { t } = useTranslation();
  const online = useOnline();
  const categories = useCategories();
  const items = useMenuItems();
  const reorder = useReorderCategories();
  const deleteItem = useDeleteItem();
  const [selectedId, setSelectedId] = useState(null);
  const [sheet, setSheet] = useState(null); // null | { category? }
  const [toDelete, setToDelete] = useState(null);
  const [announce, setAnnounce] = useState('');

  const cats = categories.data ?? [];
  const allItems = items.data ?? [];
  const selected = cats.find((c) => c.id === selectedId) ?? cats[0] ?? null;
  const visible = selected ? allItems.filter((i) => i.categoryId === selected.id) : [];
  const countOf = (id) => allItems.filter((i) => i.categoryId === id).length;

  const loading = (categories.isPending || items.isPending) && !(categories.data && items.data);
  const failure = categories.error ?? items.error;
  const retry = () => {
    categories.refetch();
    items.refetch();
  };

  function move(id, delta) {
    const ids = cats.map((c) => c.id);
    const from = ids.indexOf(id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= ids.length) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    reorder.mutate(ids);
    const name = cats[from].nameBn;
    setAnnounce(t('catalog.menu.moved', { name, position: to + 1, count: ids.length }));
  }

  async function confirmDelete() {
    try {
      const { hidden } = await deleteItem.mutateAsync(toDelete.id);
      (hidden ? toast.info : toast.success)(t(hidden ? 'catalog.items.deletedHidden' : 'catalog.items.deleted'));
      setToDelete(null);
    } catch (err) {
      setToDelete(null);
      toast.error(errorMessage(t, err));
    }
  }

  const title = t('catalog.menu.title');
  if (loading) {
    return (
      <section>
        <PageHeader title={title} />
        <MenuSkeleton />
      </section>
    );
  }
  if (failure && !(categories.data && items.data)) {
    return (
      <section>
        <PageHeader title={title} />
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <p role="alert" className="text-lg font-medium">
            {errorMessage(t, failure)}
          </p>
          <div className="flex gap-2">
            <Button onClick={retry}>{t('common.retry')}</Button>
            <Link to="/admin" className={buttonClass({ variant: 'secondary' })}>
              {t('common.home')}
            </Link>
          </div>
        </Card>
      </section>
    );
  }

  return (
    <section>
      <PageHeader
        title={title}
        subtitle={t('catalog.menu.subtitle', { categories: cats.length, items: allItems.length })}
        actions={
          <Button variant="secondary" disabled={!online} onClick={() => setSheet({})}>
            <Plus aria-hidden="true" className="size-5" />
            {t('catalog.menu.addCategory')}
          </Button>
        }
      />
      <div className="space-y-3">
        {!online && <Banner tone="warning">{t('offline.needsInternet')}</Banner>}
        {failure && (
          <Banner
            tone="danger"
            action={
              <Button variant="secondary" onClick={retry}>
                {t('common.retry')}
              </Button>
            }
          >
            {errorMessage(t, failure)}
          </Banner>
        )}

        {cats.length === 0 ? (
          <EmptyState
            illustration={<Illustration name="plate" />}
            boxed
            title={t('catalog.menu.emptyTitle')}
            body={t('catalog.menu.emptyBody')}
            action={
              <Button disabled={!online} onClick={() => setSheet({})}>
                {t('catalog.menu.addCategory')}
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-3 lg:items-start">
            <nav aria-label={t('catalog.menu.categoriesLabel')} className="min-w-0 lg:col-span-1">
              <ul className="-mx-4 flex items-stretch gap-3 overflow-x-auto px-4 py-3 no-scrollbar lg:mx-0 lg:block lg:space-y-3 lg:overflow-visible lg:p-0">
                {cats.map((c, i) => (
                  <CategoryRow
                    key={c.id}
                    category={c}
                    items={allItems.filter((i) => i.categoryId === c.id)}
                    count={countOf(c.id)}
                    selected={c.id === selected?.id}
                    index={i}
                    total={cats.length}
                    online={online}
                    busy={reorder.isPending}
                    onSelect={setSelectedId}
                    onMove={move}
                    onEdit={(category) => setSheet({ category })}
                  />
                ))}
              </ul>
            </nav>

            <div className="min-w-0 lg:col-span-2">
              <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
                <CategoryCover items={visible} size="lg" />
                <div className="min-w-0 flex-1 basis-40">
                  <h2 className="line-clamp-2 break-words type-heading text-text">{selected?.nameBn}</h2>
                  <p className="type-meta">{t('catalog.menu.itemCount', { count: visible.length })}</p>
                </div>
                {online ? (
                  <Link to={`/admin/menu/items/new?categoryId=${selected.id}`} className={buttonClass({ className: 'w-full sm:w-auto' })}>
                    <Plus aria-hidden="true" className="size-5" />
                    {t('catalog.menu.addItem')}
                  </Link>
                ) : (
                  <Button disabled className="w-full sm:w-auto">
                    <Plus aria-hidden="true" className="size-5" />
                    {t('catalog.menu.addItem')}
                  </Button>
                )}
              </div>
              {visible.length === 0 ? (
                <EmptyState
                  illustration={<Illustration name="plate" className="w-32" />}
                  boxed
                  title={t('catalog.menu.noItemsTitle')}
                  action={
                    online ? (
                      <Link to={`/admin/menu/items/new?categoryId=${selected.id}`} className={buttonClass({})}>
                        {t('catalog.menu.addItem')}
                      </Link>
                    ) : undefined
                  }
                />
              ) : (
                <AnimatedList aria-label={t('catalog.menu.itemsLabel', { name: selected.nameBn })} className="space-y-3">
                  {visible.map((item, i) => (
                    <ItemRow key={item.id} item={item} index={i} online={online} onDelete={setToDelete} />
                  ))}
                </AnimatedList>
              )}
            </div>
          </div>
        )}
      </div>

      <p role="status" className="sr-only">
        {announce}
      </p>

      {sheet && (
        <CategorySheet
          category={sheet.category}
          online={online}
          onClose={() => setSheet(null)}
          onSaved={(saved) => {
            setSheet(null);
            if (!sheet.category) setSelectedId(saved.id);
          }}
          onDeleted={(id) => {
            setSheet(null);
            if (selectedId === id) setSelectedId(null);
          }}
        />
      )}
      <ConfirmDialog
        open={!!toDelete}
        tone="danger"
        title={t('catalog.items.deleteTitle')}
        body={toDelete ? t('catalog.items.deleteBody', { name: toDelete.nameBn }) : undefined}
        confirmLabel={t('common.delete')}
        busy={deleteItem.isPending}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </section>
  );
}
