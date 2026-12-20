import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Printer, QrCode, Users } from 'lucide-react';
import { Badge, Banner, Button, buttonClass, Card, ConfirmDialog, EmptyState, Illustration, Skeleton, SkeletonList, toast } from '../../../components/ui/index.js';
import PageHeader from '../../../components/PageHeader.jsx';
import { errorMessage } from '../../../lib/errors.js';
import { useOnline } from '../../../lib/syncQueue.js';
import { useRestaurantInfo, useRotateQr, useSaveTable, useTables } from './api.js';
import { publicAppOrigin, tableQrUrl, useQrCodes } from './qr.js';
import TableSheet from './TableSheet.jsx';

function ActiveChip({ active }) {
  const { t } = useTranslation();
  return (
    <Badge tone={active ? 'success' : 'neutral'} dot>
      {active ? t('catalog.tables.active') : t('catalog.tables.inactive')}
    </Badge>
  );
}

/** One table: its QR (so the owner sees what the sticker will hold), name, section, seats, state, and the actions. */
function TableTile({ table, qr, online, onEdit, onRotate, onDeactivate, onActivate }) {
  const { t } = useTranslation();
  const label = table.label;
  return (
    <li>
      <Card padding="none" variant="raised" className="flex h-full flex-col">
        <div className="flex items-start gap-4 p-4">
          <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border-soft bg-surface-2 text-text-3">
            {qr ? (
              <img src={qr} width={96} height={96} alt={t('catalog.print.qrAlt', { label })} className={table.isActive ? 'size-full' : 'size-full opacity-30'} />
            ) : table.isActive ? (
              <Skeleton className="size-full rounded-none" />
            ) : (
              <QrCode aria-hidden="true" className="size-8" />
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <p className="min-w-0 break-words type-heading">{label}</p>
              <ActiveChip active={table.isActive} />
            </div>
            {table.section && <p className="type-meta">{table.section}</p>}
            <p className="flex items-center gap-1 type-meta">
              <Users aria-hidden="true" className="size-4 shrink-0" />
              <span>
                {t('catalog.tables.capacity')}: {table.capacity}
              </span>
            </p>
          </div>
        </div>
        <div className="mt-auto flex flex-wrap gap-2 border-t border-border-soft p-3">
          <Button variant="secondary" disabled={!online} aria-label={t('catalog.tables.editFor', { label })} onClick={() => onEdit(table)}>
            {t('common.edit')}
          </Button>
          <Button variant="soft" disabled={!online} aria-label={t('catalog.tables.rotateFor', { label })} onClick={() => onRotate(table)}>
            <QrCode aria-hidden="true" className="size-5" />
            {t('catalog.tables.rotate')}
          </Button>
          {table.isActive ? (
            <Button variant="ghost" disabled={!online} aria-label={t('catalog.tables.deactivateFor', { label })} onClick={() => onDeactivate(table)}>
              {t('catalog.tables.deactivate')}
            </Button>
          ) : (
            <Button variant="ghost" disabled={!online} aria-label={t('catalog.tables.activateFor', { label })} onClick={() => onActivate(table, true)}>
              {t('catalog.tables.activate')}
            </Button>
          )}
        </div>
      </Card>
    </li>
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
  const [toRotate, setToRotate] = useState(null);
  const [toDeactivate, setToDeactivate] = useState(null);

  const rows = tables.data ?? [];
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
        <PageHeader icon={QrCode} title={title} />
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
        icon={QrCode}
        title={title}
        actions={
          <>
            <Link to="/admin/tables/print" className={buttonClass({ variant: 'secondary' })}>
              <Printer aria-hidden="true" className="size-5" />
              {t('catalog.tables.printSheet')}
            </Link>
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
          <SkeletonList rows={4} rowClassName="h-32" />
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
          <ul aria-label={title} className="grid gap-4 lg:grid-cols-2">
            {rows.map((r) => (
              <TableTile key={r.id} table={r} qr={codes[urlOf(r)]} online={online} onEdit={(table) => setSheet({ table })} onRotate={setToRotate} onDeactivate={setToDeactivate} onActivate={setActive} />
            ))}
          </ul>
        )}
      </div>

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
