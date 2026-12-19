import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, UtensilsCrossed } from 'lucide-react';
import { Banner, Button, buttonClass, Card, ConfirmDialog, EmptyState, Money, SkeletonList, toast } from '../../../components/ui/index.js';
import PageHeader from '../../../components/PageHeader.jsx';
import { errorMessage } from '../../../lib/errors.js';
import { useOnline } from '../../../lib/syncQueue.js';
import { useCategories, useDeleteItem, useMenuItems, useReorderCategories, useSaveCategory, useSetAvailability } from './api.js';
import CategorySheet from './CategorySheet.jsx';
import Switch from './Switch.jsx';
import Thumb from './Thumb.jsx';

function ItemRow({ item, online, onDelete }) {
  const { t } = useTranslation();
  const setAvailability = useSetAvailability();
  return (
    <li>
      <Card className="flex flex-wrap items-center gap-3 p-3">
        <Thumb image={item.image} size={128} className="size-16" />
        <div className="min-w-0 flex-1">
          <Link to={`/admin/menu/items/${item.id}`} className="block min-h-11 truncate text-lg font-medium text-text hover:underline">
            {item.nameBn}
          </Link>
          <p className="flex flex-wrap items-center gap-2 text-sm text-text-2">
            <Money paisa={item.price} />
            {!item.isActive && <span className="rounded-full bg-surface-2 px-2 text-caption text-text-2">{t('catalog.items.hidden')}</span>}
          </p>
        </div>
        <Switch
          checked={item.isAvailable}
          disabled={!online}
          busy={setAvailability.isPending}
          onChange={(isAvailable) => setAvailability.mutate({ id: item.id, isAvailable })}
          name={t('catalog.items.availabilityName', { name: item.nameBn })}
          onLabel={t('catalog.items.available')}
          offLabel={t('catalog.items.soldOut')}
        />
        <Button variant="ghost" icon disabled={!online} aria-label={t('catalog.items.delete', { name: item.nameBn })} onClick={() => onDelete(item)}>
          <Trash2 aria-hidden="true" className="size-5" />
        </Button>
      </Card>
    </li>
  );
}

function CategoryRow({ category, count, selected, index, total, online, busy, onSelect, onMove, onEdit }) {
  const { t } = useTranslation();
  const save = useSaveCategory();
  return (
    <li>
      <Card selected={selected} className="p-2">
        <button
          type="button"
          aria-current={selected ? 'true' : undefined}
          onClick={() => onSelect(category.id)}
          className="flex min-h-12 w-full items-center justify-between gap-2 rounded-md px-2 text-left hover:bg-surface-2"
        >
          <span className="min-w-0 truncate text-base font-medium text-text">{category.nameBn}</span>
          <span className="shrink-0 text-sm text-text-2">{t('catalog.menu.itemCount', { count })}</span>
        </button>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <Button variant="ghost" icon disabled={!online || busy || index === 0} aria-label={t('catalog.menu.moveUp', { name: category.nameBn })} onClick={() => onMove(category.id, -1)}>
            <ArrowUp aria-hidden="true" className="size-5" />
          </Button>
          <Button variant="ghost" icon disabled={!online || busy || index === total - 1} aria-label={t('catalog.menu.moveDown', { name: category.nameBn })} onClick={() => onMove(category.id, 1)}>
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
            onChange={(isActive) =>
              save.mutate({ id: category.id, isActive }, { onError: (err) => toast.error(errorMessage(t, err)) })
            }
            name={t('catalog.menu.categoryActiveName', { name: category.nameBn })}
            onLabel={t('catalog.on')}
            offLabel={t('catalog.off')}
          />
        </div>
      </Card>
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
        <SkeletonList rows={5} rowClassName="h-16" />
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
            icon={UtensilsCrossed}
            title={t('catalog.menu.emptyTitle')}
            body={t('catalog.menu.emptyBody')}
            action={
              <Button disabled={!online} onClick={() => setSheet({})}>
                {t('catalog.menu.addCategory')}
              </Button>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            <nav aria-label={t('catalog.menu.categoriesLabel')} className="md:col-span-1">
              <ul className="space-y-2">
                {cats.map((c, i) => (
                  <CategoryRow
                    key={c.id}
                    category={c}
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

            <div className="md:col-span-2">
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <h2 className="min-w-0 flex-1 truncate text-xl font-bold">{selected?.nameBn}</h2>
                {online ? (
                  <Link to={`/admin/menu/items/new?categoryId=${selected.id}`} className={buttonClass({})}>
                    <Plus aria-hidden="true" className="size-5" />
                    {t('catalog.menu.addItem')}
                  </Link>
                ) : (
                  <Button disabled>
                    <Plus aria-hidden="true" className="size-5" />
                    {t('catalog.menu.addItem')}
                  </Button>
                )}
              </div>
              {visible.length === 0 ? (
                <EmptyState
                  icon={UtensilsCrossed}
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
                <ul aria-label={t('catalog.menu.itemsLabel', { name: selected.nameBn })} className="space-y-2">
                  {visible.map((item) => (
                    <ItemRow key={item.id} item={item} online={online} onDelete={setToDelete} />
                  ))}
                </ul>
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
