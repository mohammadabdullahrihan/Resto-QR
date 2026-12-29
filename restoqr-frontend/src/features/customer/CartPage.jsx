import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, WifiOff } from 'lucide-react';
import { Banner, Button, EmptyState, Illustration, Input, LoadingStatus, Money, Skeleton, Stepper, Textarea, buttonClass, toast } from '../../components/ui/index.js';
import { errorCode, errorMessage } from '../../lib/errors.js';
import { LIMITS } from '../../lib/pricing.js';
import { linesOf, orderPayload, useCartStore } from '../../stores/cartStore.js';
import { usePlaceOrder } from './orderApi.js';
import { useCustomer } from './context.js';
import Plate from './Plate.jsx';
import { estimate, localName, resolveLine, useOnline, usePageTitle } from './util.js';

function CartLine({ row, flagged, onRemoved }) {
  const { t, i18n } = useTranslation();
  const { line, item, variant, unitPrice } = row;
  const [editingNote, setEditingNote] = useState(false);
  const noteRef = useRef(null);
  const { setQty, setNote } = useCartStore.getState();
  const name = item ? localName(item, i18n.language) : line.name;
  const problem = row.problem ?? (flagged ? 'soldOut' : null);
  const noteToggle = useRef(null);

  // Opening the note field moves focus into it; Enter (or Escape) closes it again and hands focus back to its button.
  useEffect(() => {
    if (editingNote) noteRef.current?.focus();
  }, [editingNote]);

  return (
    <li data-cart-row className="motion-safe:animate-fade-in">
      <div className={`surface-soft p-4 ${problem ? 'border-2 border-danger' : ''}`}>
        <div className="flex items-start gap-3">
          <Plate item={item} w={200} h={200} edge="border-2" className="size-16" />
          <div className="min-w-0 flex-1">
            <p className="break-words text-lg font-bold">{name}</p>
            {variant && <span className="inline-block rounded-full bg-brand-soft px-2 text-sm font-medium text-brand-soft-fg">{variant.name}</span>}
            {line.note && !editingNote && <p className="break-words text-sm text-text-2">{line.note}</p>}
          </div>
          {unitPrice !== null && !problem && <Money paisa={unitPrice * line.qty} className="text-lg font-bold text-primary" />}
        </div>

        {problem ? (
          <div className="mt-3 space-y-2">
            <p role="alert" className="text-base font-medium text-danger">
              {t(problem === 'gone' ? 'customer.cart.lineGone' : 'customer.cart.lineSoldOut')}
            </p>
            <Button variant="danger" onClick={() => onRemoved(line, { silent: true })}>
              {t('customer.cart.removeLine')}
            </Button>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border-soft pt-3">
            <Button ref={noteToggle} variant="soft" onClick={() => setEditingNote((v) => !v)} aria-expanded={editingNote}>
              {line.note ? t('customer.cart.editNote') : t('customer.cart.addNote')}
            </Button>
            <Stepper
              value={line.qty}
              min={1}
              max={LIMITS.maxQty}
              label={name}
              onChange={(q) => setQty(line.id, q)}
              onRemove={() => onRemoved(line)}
            />
          </div>
        )}

        {editingNote && !problem && (
          <div className="mt-2">
            <Input
              ref={noteRef}
              label={t('customer.item.note')}
              maxLength={120}
              enterKeyHint="done"
              value={line.note ?? ''}
              onChange={(e) => setNote(line.id, e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== 'Escape') return;
                e.preventDefault();
                setEditingNote(false);
                noteToggle.current?.focus();
              }}
            />
          </div>
        )}
      </div>
    </li>
  );
}

const UNDO_MS = 8000; // the inline Undo outlives the 5 s toast, so a slow reader or a screen-reader user can still take it back

/** C3: review, edit and send the order. Totals here are an estimate; the server's figures are shown after sending. */
export default function CartPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { base, restaurant, table, byId, fromCache, refetchEntry } = useCustomer();
  usePageTitle(t('customer.cart.title'), restaurant.name);
  const online = useOnline();
  const loadedFor = useCartStore((s) => s.tableId);
  const lines = useCartStore(linesOf(table.id));
  const tableNote = useCartStore((s) => s.tableNote);
  const place = usePlaceOrder(table.id);
  const [flagged, setFlagged] = useState(() => new Set()); // item ids the server said are unavailable
  const [failure, setFailure] = useState(null);
  const [removed, setRemoved] = useState(null); // { line, index }: the last removed row, kept for UNDO_MS
  const focusAt = useRef(null); // row index to move focus to once the list has re-rendered
  const listRef = useRef(null);
  const headingRef = useRef(null);
  const undoRef = useRef(null);

  const ready = loadedFor === table.id;
  const resolved = useMemo(() => lines.map((l) => resolveLine(l, byId)), [lines, byId]);
  const totals = estimate(resolved, restaurant);
  // A line the server flagged stays flagged only until the refreshed menu stops showing a problem for it.
  useEffect(() => {
    // Runs only when the menu data changes (not when the server flags lines), so a fresh flag is not dropped before the refetch lands.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFlagged((prev) => {
      if (!prev.size) return prev;
      const stillBad = new Set(resolved.filter((r) => r.problem).map((r) => r.line.menuItemId));
      const next = new Set([...prev].filter((id) => !resolved.some((r) => r.line.menuItemId === id) || stillBad.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [resolved]);
  const hasProblem = resolved.some((r) => r.problem || flagged.has(r.line.menuItemId));
  const offline = fromCache || !online;
  const blockedReason = offline ? 'offline' : !restaurant.ordersEnabled ? 'ordersOff' : null;

  useEffect(() => {
    if (!removed) return undefined;
    const id = setTimeout(() => setRemoved(null), UNDO_MS);
    return () => clearTimeout(id);
  }, [removed]);

  // The removed row (and the button that had focus) is gone: put focus on the next row's stepper, else the previous row,
  // else the undo notice (empty cart) or the list heading, so keyboard and screen-reader users never fall back to <body>.
  useEffect(() => {
    if (focusAt.current === null) return;
    const rows = listRef.current?.querySelectorAll('[data-cart-row]') ?? [];
    const row = rows[Math.min(focusAt.current, rows.length - 1)];
    const target = (row?.querySelector('[role="group"] button') ?? row?.querySelector('button')) ?? undoRef.current ?? headingRef.current;
    target?.focus();
    focusAt.current = null;
  }, [lines, removed]);

  function undoRemoval(line, index) {
    useCartStore.getState().restore(line, index);
    setRemoved(null);
    focusAt.current = index;
  }

  function removeLine(line, { silent = false } = {}) {
    const store = useCartStore.getState();
    const index = store.lines.findIndex((l) => l.id === line.id);
    store.remove(line.id);
    focusAt.current = index;
    if (silent) return;
    setRemoved({ line, index });
    toast.undo(t('customer.cart.removed', { name: line.name }), { label: t('common.undo'), onClick: () => undoRemoval(line, index) });
  }

  const undoNotice = removed && (
    <Banner tone="info" action={<Button ref={undoRef} variant="secondary" onClick={() => undoRemoval(removed.line, removed.index)}>{t('common.undo')}</Button>}>
      {t('customer.cart.removed', { name: removed.line.name })}
    </Banner>
  );

  function submit() {
    const store = useCartStore.getState();
    setFailure(null);
    // One clientOrderId per cart content, reused when the same content is sent again (lost response, flaky signal).
    const clientOrderId = store.clientOrderId();
    const estimated = totals?.total;
    place.mutate(
      { clientOrderId, ...orderPayload(store) },
      {
        onSuccess: (order) => {
          navigate(`${base}/order/${order.id}`, { replace: true, state: { priceChanged: estimated !== undefined && estimated !== order.total } });
        },
        onError: (err) => {
          const code = errorCode(err);
          if (code === 'TABLE_TOKEN_INVALID') return; // the layout already switched to the scan-again card
          if (code === 'ITEM_UNAVAILABLE') {
            setFlagged(new Set(err.details?.itemIds ?? []));
            // The server's list marks the lines until they are removed; the fresh menu then says the same by itself.
            refetchEntry();
            setFailure({ message: t('customer.cart.unavailable') });
          } else if (code === 'NOT_FOUND') {
            refetchEntry(); // an item was removed from the menu: the fresh menu marks the line
            setFailure({ message: t('customer.cart.itemsGone') });
          } else if (code === 'ORDERS_DISABLED' || code === 'PLAN_LIMIT') {
            refetchEntry();
            setFailure({ message: errorMessage(t, err) });
          } else if (code === 'NETWORK') {
            setFailure({ message: t('customer.cart.sendFailed'), retry: true });
          } else {
            setFailure({ message: errorMessage(t, err), retry: true });
          }
        },
      },
    );
  }

  const back = (
    <Link to={base} className={buttonClass({ variant: 'ghost', className: 'self-start' })}>
      <ArrowLeft aria-hidden="true" className="size-5" />
      {t('customer.cart.backToMenu')}
    </Link>
  );

  if (!ready) {
    return (
      <LoadingStatus className="space-y-3 p-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="surface-soft flex gap-3 p-4">
            <Skeleton className="size-16 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-3/4 rounded-xl" />
              <Skeleton className="h-4 w-1/3 rounded-xl" />
            </div>
          </div>
        ))}
      </LoadingStatus>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="flex flex-1 flex-col p-4">
        {back}
        {undoNotice}
        <div className="surface-soft mt-4">
          <EmptyState
            as="h1"
            illustration={<Illustration name="basket" />}
            title={t('customer.cart.empty')}
            body={t('customer.cart.emptyHint')}
            action={
              <div className="flex flex-col items-center gap-4">
                <span aria-hidden="true" className="flex -space-x-3">
                  {[...byId.values()].filter((i) => i.image && i.isAvailable).slice(0, 4).map((i) => (
                    <Plate key={i.id} item={i} edge="border-2" className="size-12" />
                  ))}
                </span>
                <Link to={base} className={buttonClass({ size: 'lg' })}>
                  {t('customer.cart.backToMenu')}
                </Link>
              </div>
            }
          />
        </div>
      </div>
    );
  }

  const itemCount = lines.reduce((n, l) => n + l.qty, 0);
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 space-y-4 p-4">
        {back}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 ref={headingRef} tabIndex={-1} className="type-title focus:outline-none">
            {t('customer.cart.title')}
          </h1>
          <span className="rounded-full bg-brand-soft px-3 text-sm font-medium text-brand-soft-fg ring-1 ring-brand-edge">{t('customer.menu.itemCount', { count: itemCount })}</span>
        </div>
        {undoNotice}

        {blockedReason && (
          <Banner tone="warning">
            <span className="flex items-start gap-2">
              {blockedReason === 'offline' && <WifiOff aria-hidden="true" className="mt-1 size-4 shrink-0" />}
              {t(blockedReason === 'offline' ? 'customer.menu.offline' : 'customer.menu.ordersOff')}
            </span>
          </Banner>
        )}
        {hasProblem && <Banner tone="danger">{t('customer.cart.fixLines')}</Banner>}

        <ul ref={listRef} className="space-y-3">
          {resolved.map((row) => (
            <CartLine key={row.line.id} row={row} flagged={flagged.has(row.line.menuItemId)} onRemoved={removeLine} />
          ))}
        </ul>

        <div className="surface-soft p-4">
          <Textarea
            label={t('customer.cart.tableNote')}
            hint={t('customer.cart.tableNoteHint')}
            rows={2}
            maxLength={200}
            value={tableNote}
            onChange={(e) => useCartStore.getState().setTableNote(e.target.value)}
          />
        </div>

        {table.kind === 'takeaway' && <Banner tone="info">{t('customer.takeaway.cartNote')}</Banner>}

        {totals && (
          <section className="surface-soft p-5" aria-labelledby="cart-summary">
            <h2 id="cart-summary" className="mb-3 type-heading">
              {t('customer.cart.summary')}
            </h2>
            <dl className="space-y-2 text-base">
              <div className="flex justify-between">
                <dt className="text-text-2">{t('common.subtotal')}</dt>
                <dd>
                  <Money paisa={totals.subtotal} />
                </dd>
              </div>
              {totals.vat > 0 && (
                <div className="flex justify-between">
                  <dt className="text-text-2">{t('common.vat')}</dt>
                  <dd>
                    <Money paisa={totals.vat} />
                  </dd>
                </div>
              )}
              {totals.serviceCharge > 0 && (
                <div className="flex justify-between">
                  <dt className="text-text-2">{t('common.serviceCharge')}</dt>
                  <dd>
                    <Money paisa={totals.serviceCharge} />
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between rounded-2xl bg-brand-soft px-4 py-3 text-xl font-bold ring-1 ring-brand-edge">
                <dt>{t('common.total')}</dt>
                <dd className="text-brand-soft-fg">
                  <Money paisa={totals.total} />
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-sm text-text-2">{t('customer.cart.estimateNote')}</p>
          </section>
        )}
      </div>

      <div className="sticky bottom-0 z-sticky rounded-t-3xl bg-surface pb-safe elevate-up">
        <div className="space-y-2 p-4">
          {failure && <Banner tone="danger">{failure.message}</Banner>}
          <div className="flex items-center gap-3">
            {totals && (
              <div className="shrink-0">
                <p className="type-meta">{t('common.total')}</p>
                <Money paisa={totals.total} className="text-xl font-bold" />
              </div>
            )}
            <Button size="lg" className="flex-1" loading={place.isPending} disabled={Boolean(blockedReason) || hasProblem || !totals} onClick={submit}>
              {failure?.retry ? t('customer.cart.retry') : t('customer.cart.send')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
