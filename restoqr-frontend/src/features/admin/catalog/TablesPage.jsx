import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Printer, QrCode } from 'lucide-react';
import { Banner, Button, buttonClass, Card, ConfirmDialog, cx, EmptyState, toast } from '../../../components/ui/index.js';
import PageHeader from '../../../components/PageHeader.jsx';
import { errorMessage } from '../../../lib/errors.js';
import { useOnline } from '../../../lib/syncQueue.js';
import { useRotateQr, useSaveTable, useTables } from './api.js';
import TableSheet from './TableSheet.jsx';
import ResponsiveList from '../ResponsiveList.jsx';

function ActiveChip({ active }) {
  const { t } = useTranslation();
  return (
    <span className={cx('inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium', active ? 'bg-success-bg text-success' : 'bg-surface-2 text-text-2')}>
      <span aria-hidden="true" className="size-2 rounded-full bg-current" />
      {active ? t('catalog.tables.active') : t('catalog.tables.inactive')}
    </span>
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

  const columns = [
    { key: 'label', header: t('catalog.tables.label') },
    { key: 'section', header: t('catalog.tables.section'), render: (r) => r.section ?? '' },
    { key: 'capacity', header: t('catalog.tables.capacity'), align: 'right' },
    { key: 'isActive', header: t('catalog.tables.status'), render: (r) => <ActiveChip active={r.isActive} /> },
  ];

  // The buttons of one row: in a table cell on md and up, a full-width row of 48 px buttons in a phone card.
  const rowActions = (r, btn) => (
    <>
      <Button {...btn} variant="secondary" disabled={!online} aria-label={t('catalog.tables.editFor', { label: r.label })} onClick={() => setSheet({ table: r })}>
        {t('common.edit')}
      </Button>
      <Button {...btn} variant="secondary" disabled={!online} aria-label={t('catalog.tables.rotateFor', { label: r.label })} onClick={() => setToRotate(r)}>
        <QrCode aria-hidden="true" className="size-5" />
        {t('catalog.tables.rotate')}
      </Button>
      {r.isActive ? (
        <Button {...btn} variant="ghost" disabled={!online} aria-label={t('catalog.tables.deactivateFor', { label: r.label })} onClick={() => setToDeactivate(r)}>
          {t('catalog.tables.deactivate')}
        </Button>
      ) : (
        <Button {...btn} variant="ghost" disabled={!online} aria-label={t('catalog.tables.activateFor', { label: r.label })} onClick={() => setActive(r, true)}>
          {t('catalog.tables.activate')}
        </Button>
      )}
    </>
  );

  // Top of a phone card: name, section, seats and state.
  const tableCard = (r) => (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-lg font-medium">{r.label}</p>
        <p className="text-sm text-text-2">
          {r.section ? `${r.section} · ` : ''}
          {t('catalog.tables.capacity')}: {r.capacity}
        </p>
      </div>
      <ActiveChip active={r.isActive} />
    </div>
  );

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
        <ResponsiveList
          caption={title}
          columns={columns}
          actionsHeader={t('catalog.tables.actions')}
          actions={rowActions}
          card={tableCard}
          rows={rows}
          loading={tables.isPending}
          empty={
            <EmptyState
              icon={QrCode}
              title={t('catalog.tables.emptyTitle')}
              body={t('catalog.tables.emptyBody')}
              action={
                <Button disabled={!online} onClick={() => setSheet({})}>
                  {t('catalog.tables.add')}
                </Button>
              }
            />
          }
        />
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
