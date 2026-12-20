import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCheck, Plus, QrCode, UserRound, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Card, cx, Input, LoadingStatus, Money, PriceTag, Sheet, Skeleton, Stepper, StatusChip, toast } from '../../components/ui/index.js';
import { errorCode, errorMessage } from '../../lib/errors.js';
import { elapsedSeconds, formatTime } from '../../lib/format.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useNow } from '../../lib/useNow.js';
import { useConfirmOrder, useOrder, useRejectOrder, useStaffMenu, useTableLabels } from './api.js';
import MenuPicker from './MenuPicker.jsx';
import OfflineNotice from './OfflineNotice.jsx';
import OrderAge from './OrderAge.jsx';
import { addToLines, draftFromOrder, estimateTotals, isDirty, resolveVariants, toApiItems } from './orderUtils.js';
import RejectDialog from './RejectDialog.jsx';
import RemovedBar from './RemovedBar.jsx';
import { useNames } from './useLineName.js';
import { useServeAction } from './useServe.js';
import { useUndoRemove } from './useUndoRemove.js';

const INBOX = '/staff/waiter';

/** W2: review one order. A `placed` order can be edited, confirmed or rejected; any other is read-only (docs/02 §4.3). */
export default function OrderReview() {
  const { id } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const query = useOrder(id);
  const labels = useTableLabels();

  // 404 (also another restaurant's order): staff go back to their home, never a "this exists elsewhere" hint.
  const missing = query.isError && errorCode(query.error) === 'NOT_FOUND';
  useEffect(() => {
    if (!missing) return;
    toast.error(t('errors.NOT_FOUND'));
    navigate(INBOX, { replace: true });
  }, [missing, navigate, t]);

  if (query.data) {
    return (
      <>
        <OfflineNotice query={query} className="mx-auto mb-3 max-w-3xl" />
        <ReviewBody key={query.data.id} order={query.data} tableLabel={labels.get(query.data.tableId)} />
      </>
    );
  }
  if (query.isError && !missing) {
    return (
      <Card className="mx-auto max-w-md text-center">
        <p className="text-lg font-medium">{errorMessage(t, query.error)}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button onClick={() => query.refetch()}>{t('common.retry')}</Button>
          <Link to={INBOX} className="inline-flex min-h-12 items-center rounded-md px-4 text-base font-medium text-text-2 hover:bg-surface-2">
            {t('common.home')}
          </Link>
        </div>
      </Card>
    );
  }
  return (
    <LoadingStatus className="mx-auto max-w-3xl space-y-3">
      <Skeleton className="h-12 w-48" />
      <Skeleton className="h-24 w-full rounded-2xl" />
      <Skeleton className="h-24 w-full rounded-2xl" />
      <Skeleton className="h-32 w-full rounded-2xl" />
    </LoadingStatus>
  );
}

function ReviewBody({ order, tableLabel }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const online = useOnline();
  const now = useNow(1000);
  const menu = useStaffMenu();
  const confirm = useConfirmOrder();
  const reject = useRejectOrder();
  const { serve, servingId } = useServeAction();

  const [draft, setDraft] = useState(() => draftFromOrder(order));
  const [flagged, setFlagged] = useState(() => new Set()); // menu item ids the server said are sold out
  const [rejectOpen, setRejectOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [lastAdded, setLastAdded] = useState('');
  const listRef = useRef(null);
  const headingRef = useRef(null);

  const placed = order.status === 'placed';
  const { lines, ok: resolvable } = resolveVariants(draft, menu.data?.items);
  const canEdit = placed && resolvable;
  const dirty = placed && isDirty(order, lines);
  const estimate = dirty ? estimateTotals(lines, order) : null;
  const shown = estimate ?? order;
  const label = tableLabel ?? '—';
  const { nameOfItem, nameOfLine } = useNames(menu.data?.items);
  const { remove, pending, undo } = useUndoRemove({ lines, setLines: setDraft, nameOf: nameOfLine, listRef, fallbackRef: headingRef });

  const edit = (key, patch) => setDraft((d) => d.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  function add(item, variant) {
    setDraft((d) => addToLines(resolveVariants(d, menu.data?.items).lines, item, variant));
    setLastAdded(t('waiter.review.added', { name: variant ? `${nameOfItem(item)} · ${variant.name}` : nameOfItem(item) }));
  }

  // Server answers that mean "this order is no longer yours to act on" send the waiter back to the inbox (docs/02 §2.5).
  function onError(e) {
    toast.error(errorMessage(t, e));
    if (errorCode(e) === 'ORDER_STATE_INVALID') navigate(INBOX);
    if (errorCode(e) === 'ITEM_UNAVAILABLE') setFlagged(new Set(e.details?.itemIds ?? []));
  }

  const onConfirm = () =>
    confirm.mutate(
      { id: order.id, items: dirty ? toApiItems(lines) : undefined },
      {
        onSuccess: () => {
          toast.success(t('waiter.review.confirmed', { no: order.orderNo }));
          navigate(INBOX);
        },
        onError,
      },
    );

  const onReject = (reasonCode, note) =>
    reject.mutate(
      { id: order.id, reasonCode, note },
      {
        onSuccess: () => {
          toast.success(t('waiter.review.rejected', { no: order.orderNo }));
          navigate(INBOX);
        },
        onError: (e) => {
          setRejectOpen(false);
          onError(e);
        },
      },
    );

  const SourceIcon = order.source === 'qr' ? QrCode : UserRound;

  return (
    <section className={cx('mx-auto max-w-3xl', placed && 'pb-24')}>
      <Link to={INBOX} className="mb-3 inline-flex min-h-12 items-center gap-2 rounded-xl px-3 text-base font-medium text-text-2 transition-ui hover:bg-surface-2 hover:text-text">
        <ArrowLeft aria-hidden="true" className="size-5" />
        {t('common.back')}
      </Link>

      <header className="surface-raised mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
        <h1 ref={headingRef} tabIndex={-1} className="type-title">
          {t('waiter.order.table', { label })}
        </h1>
        <span className="text-base font-medium tabular-nums text-text-2">{t('waiter.order.no', { no: order.orderNo })}</span>
        <StatusChip status={order.status} />
        <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-3 py-1 text-sm font-medium text-text-2">
          <SourceIcon aria-hidden="true" className="size-4" />
          {t(`waiter.order.source.${order.source}`, { defaultValue: order.source })}
        </span>
        <span className="ml-auto">
          {placed ? <OrderAge seconds={elapsedSeconds(order.placedAt, now)} /> : <span className="text-sm text-text-2">{t('waiter.review.placedAt', { time: formatTime(order.placedAt) })}</span>}
        </span>
      </header>

      {order.tableNote && (
        <Banner tone="info" className="mb-3">
          <span className="font-medium">{t('waiter.review.tableNote')}</span> {order.tableNote}
        </Banner>
      )}
      {order.status === 'rejected' && order.rejectionReasonCode && (
        <Banner tone="danger" className="mb-3">
          {t(`waiter.reject.reasons.${order.rejectionReasonCode}`, { defaultValue: order.rejectionReasonCode })}
          {order.rejectionNote ? ` — ${order.rejectionNote}` : ''}
        </Banner>
      )}
      {placed && !online && (
        <Banner tone="warning" className="mb-3">
          {t('offline.needsInternet')}
        </Banner>
      )}
      {placed && !resolvable && !menu.isPending && (
        <Banner tone="info" className="mb-3">
          {t('waiter.review.editLocked')}
        </Banner>
      )}
      {flagged.size > 0 && (
        <Banner tone="danger" className="mb-3">
          {t('waiter.review.soldOutLines')}
        </Banner>
      )}

      <RemovedBar pending={pending} onUndo={undo} className="mb-3" />
      <ul ref={listRef} className="space-y-3" aria-label={t('waiter.review.lines')}>
        {lines.map((line, index) => {
          const soldOut = flagged.has(line.menuItemId);
          const name = nameOfLine(line);
          return (
            <li key={line.key} data-line-key={line.key}>
              <Card className={cx(soldOut && 'outline outline-2 outline-danger')}>
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="type-subheading text-text">{name}</p>
                    {line.variantName && <p className="type-meta">{line.variantName}</p>}
                    {soldOut && (
                      <p className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-danger">
                        <AlertCircle aria-hidden="true" className="size-4" />
                        {t('waiter.review.soldOut')}
                      </p>
                    )}
                    {!canEdit && line.note && <p className="mt-1 text-text-2">{t('waiter.review.noteShown', { note: line.note })}</p>}
                  </div>
                  <PriceTag paisa={line.unitPrice * line.qty} className="pt-1" />
                </div>
                <div className="mt-2">
                  {canEdit ? (
                    <Stepper
                      value={line.qty}
                      onChange={(qty) => edit(line.key, { qty })}
                      onRemove={lines.length > 1 ? () => remove(line, index) : undefined}
                      label={t('waiter.review.qtyOf', { name })}
                    />
                  ) : (
                    <span className="rounded-full bg-brand-soft-2 px-3 py-1 text-base font-bold tabular-nums text-brand-soft-fg">{t('waiter.review.qty', { qty: line.qty })}</span>
                  )}
                </div>
                {canEdit && (
                  <div className="mt-2">
                    <Input
                      size="md"
                      label={t('waiter.review.note')}
                      maxLength={120}
                      value={line.note}
                      onChange={(e) => edit(line.key, { note: e.target.value })}
                    />
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>

      {canEdit && (
        <Button variant="secondary" size="lg" className="mt-3" onClick={() => setPickerOpen(true)}>
          <Plus aria-hidden="true" className="size-5" />
          {t('waiter.review.addItem')}
        </Button>
      )}

      <Card variant="raised" padding="lg" className="mt-4">
        <dl className="space-y-1">
          <Row label={t('common.subtotal')} paisa={shown.subtotal} />
          <Row label={t('common.vat')} paisa={shown.vat} />
          <Row label={t('common.serviceCharge')} paisa={shown.serviceCharge} />
          <Row label={t('common.total')} paisa={shown.total} strong />
        </dl>
        {dirty && <p className="mt-2 text-sm text-text-2">{t('waiter.review.estimate')}</p>}
      </Card>

      {placed && (
        <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-border-soft bg-surface p-3 pb-safe shadow-lg">
          <div className="mx-auto flex max-w-3xl items-center gap-2">
            <Button variant="danger" size="lg" disabled={!online} onClick={() => setRejectOpen(true)}>
              <X aria-hidden="true" className="size-5" />
              {t('waiter.review.reject')}
            </Button>
            <Button size="lg" className="flex-1" disabled={!online} loading={confirm.isPending} onClick={onConfirm}>
              <CheckCheck aria-hidden="true" className="size-5" />
              {t('waiter.review.confirm')}
            </Button>
          </div>
        </div>
      )}
      {order.status === 'ready' && (
        <Button size="lg" className="mt-4 w-full" loading={servingId === order.id} onClick={() => serve(order)}>
          <CheckCheck aria-hidden="true" className="size-5" />
          {t('waiter.actions.serve')}
        </Button>
      )}

      {rejectOpen && <RejectDialog onClose={() => setRejectOpen(false)} onSubmit={onReject} busy={reject.isPending} />}

      <Sheet
        open={pickerOpen}
        onClose={() => {
          setPickerOpen(false);
          setLastAdded('');
        }}
        title={t('waiter.review.addItem')}
        footer={
          <>
            <p role="status" className="mr-auto text-text-2">
              {lastAdded}
            </p>
            <Button
              onClick={() => {
                setPickerOpen(false);
                setLastAdded('');
              }}
            >
              {t('waiter.review.done')}
            </Button>
          </>
        }
      >
        {menu.data ? (
          <MenuPicker menu={menu.data} onPick={add} />
        ) : menu.isError ? (
          <Banner tone="danger">{errorMessage(t, menu.error)}</Banner>
        ) : (
          <Skeleton className="h-24 w-full" />
        )}
      </Sheet>
    </section>
  );
}

function Row({ label, paisa, strong = false }) {
  return (
    <div className={cx('flex items-center justify-between gap-2', strong ? 'mt-2 border-t border-dashed border-border pt-3' : 'text-text-2')}>
      <dt className={strong ? 'type-subheading text-text' : undefined}>{label}</dt>
      <dd>{strong ? <PriceTag paisa={paisa} size="lg" tone="brand" /> : <Money paisa={paisa} />}</dd>
    </div>
  );
}
