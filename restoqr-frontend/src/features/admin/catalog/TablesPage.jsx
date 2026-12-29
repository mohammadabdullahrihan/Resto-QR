import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Copy, Eye, MapPin, Pencil, Plus, Printer, QrCode, ShoppingBag, Users } from 'lucide-react';
import { Badge, Banner, Button, buttonClass, Card, ConfirmDialog, cx, EmptyState, Illustration, Skeleton, toast } from '../../../components/ui/index.js';
import { AnimatedList, ListItem } from '../../../components/staff/AnimatedList.jsx';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { TileCardsSkeleton } from '../../../components/staff/Skeletons.jsx';
import PageHeader from '../../../components/PageHeader.jsx';
import { errorMessage } from '../../../lib/errors.js';
import { TAKEAWAY_LABELS } from '../../../lib/enums.js';
import { useOnline } from '../../../lib/syncQueue.js';
import { useRestaurantInfo, useRotateQr, useSaveTable, useTables } from './api.js';
import { publicAppOrigin, tableQrUrl, useQrCodes } from './qr.js';
import CustomerPreview from './CustomerPreview.jsx';
import TableSheet from './TableSheet.jsx';

function ActiveChip({ active }) {
  const { t } = useTranslation();
  return (
    <Badge tone={active ? 'success' : 'neutral'} dot>
      {active ? t('catalog.tables.active') : t('catalog.tables.inactive')}
    </Badge>
  );
}

/** One table as a soft card: the number tile, its section, seats and state, the QR the sticker will hold, and the actions. */
function TableTile({ table, qr, link, online, onEdit, onRotate, onDeactivate, onActivate }) {
  const { t } = useTranslation();
  const label = table.label;
  const takeaway = table.kind === 'takeaway';

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t('catalog.tables.takeaway.copied'));
    } catch {
      toast.error(t('catalog.tables.takeaway.copyFailed'));
    }
  }
  return (
    <ListItem as="li">
      <SoftCard bare className="h-full">
        <div className="flex h-full flex-col rounded-2xl bg-surface">
          <div className="flex items-start gap-3 p-4">
            <span
              className={cx(
                'flex min-h-14 min-w-14 max-w-32 shrink-0 items-center justify-center break-words rounded-2xl px-2 text-center type-heading',
                table.isActive ? 'bg-brand-soft-2 text-brand-soft-fg' : 'bg-surface-2 text-text-2',
              )}
            >
              {label}
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <ActiveChip active={table.isActive} />
              {takeaway && (
                <p className="flex items-center gap-1 type-meta">
                  <ShoppingBag aria-hidden="true" className="size-4 shrink-0" />
                  <span>{t('catalog.tables.takeaway.note')}</span>
                </p>
              )}
              {table.section && (
                <p className="flex items-center gap-1 type-meta">
                  <MapPin aria-hidden="true" className="size-4 shrink-0" />
                  <span className="min-w-0 break-words">{table.section}</span>
                </p>
              )}
              {!takeaway && (
                <p className="flex items-center gap-1 type-meta">
                  <Users aria-hidden="true" className="size-4 shrink-0" />
                  <span>
                    {t('catalog.tables.capacity')}: {table.capacity}
                  </span>
                </p>
              )}
            </div>
            <div className="flex size-24 shrink-0 flex-col items-center justify-center overflow-hidden rounded-2xl border border-border-soft bg-surface-2 text-text-3">
              {qr ? (
                <img src={qr} width={96} height={96} alt={t('catalog.print.qrAlt', { label })} className={table.isActive ? 'size-full' : 'size-full opacity-30'} />
              ) : table.isActive ? (
                <Skeleton className="size-full rounded-none" />
              ) : (
                <>
                  <QrCode aria-hidden="true" className="size-8" strokeWidth={1.5} />
                  <span className="text-caption">{t('catalog.tables.qrOff')}</span>
                </>
              )}
            </div>
          </div>
          <div className="mt-auto flex flex-wrap gap-2 border-t border-border-soft p-3">
            {takeaway ? (
              link && (
                <Button variant="secondary" className="grow sm:grow-0" onClick={copyLink}>
                  <Copy aria-hidden="true" className="size-5" />
                  {t('catalog.tables.takeaway.copy')}
                </Button>
              )
            ) : (
              <Button variant="secondary" className="grow sm:grow-0" disabled={!online} aria-label={t('catalog.tables.editFor', { label })} onClick={() => onEdit(table)}>
                <Pencil aria-hidden="true" className="size-5" />
                {t('common.edit')}
              </Button>
            )}
            <Button variant="ghost" className="grow sm:grow-0" disabled={!online} aria-label={t('catalog.tables.rotateFor', { label })} onClick={() => onRotate(table)}>
              <QrCode aria-hidden="true" className="size-5" />
              {t('catalog.tables.rotate')}
            </Button>
            {table.isActive ? (
              <Button
                variant="ghost"
                className="grow sm:ml-auto sm:grow-0"
                disabled={!online}
                aria-label={t('catalog.tables.deactivateFor', { label })}
                onClick={() => onDeactivate(table)}
              >
                {t('catalog.tables.deactivate')}
              </Button>
            ) : (
              <Button
                variant="soft"
                className="grow sm:ml-auto sm:grow-0"
                disabled={!online}
                aria-label={t('catalog.tables.activateFor', { label })}
                onClick={() => onActivate(table, true)}
              >
                {t('catalog.tables.activate')}
              </Button>
            )}
          </div>
        </div>
      </SoftCard>
    </ListItem>
  );
}

/** A3 /admin/tables: the table list with add/edit, deactivate and "new QR" (which kills the printed one). */
export default function TablesPage() {
  const { t } = useTranslation();
  const online = useOnline();
  const tables = useTables();
  const save = useSaveTable();
  const rotate = useRotateQr();
  const [sheet, setSheet] = useState(null); // null | { table? }
  const [preview, setPreview] = useState(false); // the "what will my customer see" phone
  const [toRotate, setToRotate] = useState(null);
  const [toDeactivate, setToDeactivate] = useState(null);

  const rows = tables.data ?? [];
  const hasTakeaway = rows.some((r) => r.kind === 'takeaway');
  const title = t('catalog.tables.title');

  async function confirmRotate() {
    try {
      await rotate.mutateAsync(toRotate.id);
      toast.success(t('catalog.tables.rotated', { label: toRotate.label }));
    } catch (err) {
      toast.error(errorMessage(t, err));
    }
    setToRotate(null);
  }

  async function enableTakeaway() {
    try {
      await save.mutateAsync({ label: TAKEAWAY_LABELS[0], kind: 'takeaway' });
      toast.success(t('catalog.tables.takeaway.enabled'));
    } catch (err) {
      toast.error(errorMessage(t, err));
    }
  }

  async function setActive(table, isActive) {
    try {
      await save.mutateAsync({ id: table.id, isActive });
      toast.success(t(isActive ? 'catalog.tables.activated' : 'catalog.tables.deactivated', { label: table.label }));
    } catch (err) {
      toast.error(errorMessage(t, err));
    }
    setToDeactivate(null);
  }

  // The QR of every active table, drawn here as small previews (the same URLs the print sheet encodes). If the restaurant
  // cannot be read the tiles simply show no preview.
  const restaurant = useRestaurantInfo();
  const slug = restaurant.data?.slug;
  const origin = publicAppOrigin();
  const urlOf = (table) => (slug && table.isActive && table.qrToken ? tableQrUrl(slug, table.qrToken, origin) : null);
  const { codes } = useQrCodes(rows.map(urlOf).filter(Boolean));

  if (tables.isError && !tables.data) {
    return (
      <section>
        <PageHeader title={title} />
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <p role="alert" className="text-lg font-medium">
            {errorMessage(t, tables.error)}
          </p>
          <div className="flex gap-2">
            <Button onClick={() => tables.refetch()}>{t('common.retry')}</Button>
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
        subtitle={
          rows.length
            ? t('catalog.tables.subtitle', {
                count: rows.length,
                active: rows.filter((r) => r.isActive).length,
                seats: rows.filter((r) => r.isActive && r.kind !== 'takeaway').reduce((n, r) => n + (r.capacity ?? 0), 0),
              })
            : undefined
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => setPreview(true)}>
              <Eye aria-hidden="true" className="size-5" />
              {t('catalog.tables.previewOpen')}
            </Button>
            <Link to="/admin/tables/print" className={buttonClass({ variant: 'secondary' })}>
              <Printer aria-hidden="true" className="size-5" />
              {t('catalog.tables.printSheet')}
            </Link>
            {!hasTakeaway && !tables.isPending && (
              <Button variant="secondary" disabled={!online || save.isPending} onClick={enableTakeaway}>
                <ShoppingBag aria-hidden="true" className="size-5" />
                {t('catalog.tables.takeaway.enable')}
              </Button>
            )}
            <Button disabled={!online} onClick={() => setSheet({})}>
              <Plus aria-hidden="true" className="size-5" />
              {t('catalog.tables.add')}
            </Button>
          </>
        }
      />
      <div className="space-y-3">
        {!online && <Banner tone="warning">{t('offline.needsInternet')}</Banner>}
        {tables.isError && (
          <Banner
            tone="danger"
            action={
              <Button variant="secondary" onClick={() => tables.refetch()}>
                {t('common.retry')}
              </Button>
            }
          >
            {errorMessage(t, tables.error)}
          </Banner>
        )}
        {tables.isPending ? (
          <TileCardsSkeleton />
        ) : rows.length === 0 ? (
          <EmptyState
            illustration={<Illustration name="table" />}
            boxed
            title={t('catalog.tables.emptyTitle')}
            body={t('catalog.tables.emptyBody')}
            action={
              <Button disabled={!online} onClick={() => setSheet({})}>
                {t('catalog.tables.add')}
              </Button>
            }
          />
        ) : (
          <AnimatedList aria-label={title} className="grid gap-4 lg:grid-cols-2">
            {rows.map((r) => (
              <TableTile
                key={r.id}
                table={r}
                qr={codes[urlOf(r)]}
                link={urlOf(r)}
                online={online}
                onEdit={(table) => setSheet({ table })}
                onRotate={setToRotate}
                onDeactivate={setToDeactivate}
                onActivate={setActive}
              />
            ))}
          </AnimatedList>
        )}
      </div>

      {preview && <CustomerPreview open onClose={() => setPreview(false)} />}
      {sheet && <TableSheet table={sheet.table} online={online} onClose={() => setSheet(null)} onSaved={() => setSheet(null)} />}
      <ConfirmDialog
        open={!!toRotate}
        tone="danger"
        title={t('catalog.tables.rotateTitle', { label: toRotate?.label })}
        body={t('catalog.tables.rotateBody')}
        confirmLabel={t('catalog.tables.rotateConfirm')}
        busy={rotate.isPending}
        onConfirm={confirmRotate}
        onCancel={() => setToRotate(null)}
      />
      <ConfirmDialog
        open={!!toDeactivate}
        tone="danger"
        title={t('catalog.tables.deactivateTitle', { label: toDeactivate?.label })}
        body={t('catalog.tables.deactivateBody')}
        confirmLabel={t('catalog.tables.deactivate')}
        busy={save.isPending}
        onConfirm={() => setActive(toDeactivate, false)}
        onCancel={() => setToDeactivate(null)}
      />
    </section>
  );
}
