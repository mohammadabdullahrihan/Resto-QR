import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ShoppingCart, WifiOff } from 'lucide-react';
import { Banner, Button, Card, Input, Money, SkeletonList, Stepper, EmptyState, Textarea, buttonClass, toast } from '../../components/ui/index.js';
import { errorCode, errorMessage } from '../../lib/errors.js';
import { LIMITS } from '../../lib/pricing.js';
import { linesOf, orderPayload, useCartStore } from '../../stores/cartStore.js';
import { usePlaceOrder } from './api.js';
import { useCustomer } from './context.js';
import { setLastOrderId } from './session.js';
import { estimate, localName, resolveLine, useOnline } from './util.js';

function CartLine({ row, flagged, onRemoved }) {
  const { t, i18n } = useTranslation();
  const { line, item, variant, unitPrice } = row;
  const [editingNote, setEditingNote] = useState(false);
  const { setQty, setNote } = useCartStore.getState();
  const name = item ? localName(item, i18n.language) : line.name;
  const problem = row.problem ?? (flagged ? 'soldOut' : null);

  return (
    <li>
      <Card className={problem ? 'border-2 border-danger' : undefined}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-lg font-medium">{name}</p>
            {variant && <p className="text-sm text-text-2">{variant.name}</p>}
            {line.note && !editingNote && <p className="text-sm text-text-2">{line.note}</p>}
          </div>
          {unitPrice !== null && !problem && <Money paisa={unitPrice * line.qty} className="text-lg font-medium" />}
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
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" onClick={() => setEditingNote((v) => !v)} aria-expanded={editingNote}>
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
            <Input label={t('customer.item.note')} maxLength={120} value={line.note ?? ''} onChange={(e) => setNote(line.id, e.target.value)} />
          </div>
        )}
      </Card>
    </li>
  );
}

/** C3: review, edit and send the order. Totals here are an estimate; the server's figures are shown after sending. */
export default function CartPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { base, restaurant, table, byId, fromCache, refetchEntry } = useCustomer();
  const online = useOnline();
  const loadedFor = useCartStore((s) => s.tableId);
  const lines = useCartStore(linesOf(table.id));
  const tableNote = useCartStore((s) => s.tableNote);
  const place = usePlaceOrder();
  const [flagged, setFlagged] = useState(() => new Set()); // item ids the server said are unavailable
  const [failure, setFailure] = useState(null);

  const ready = loadedFor === table.id;
  const resolved = useMemo(() => lines.map((l) => resolveLine(l, byId)), [lines, byId]);
  const totals = estimate(resolved, restaurant);
  const hasProblem = resolved.some((r) => r.problem || flagged.has(r.line.menuItemId));
  const offline = fromCache || !online;
  const blockedReason = offline ? 'offline' : !restaurant.ordersEnabled ? 'ordersOff' : null;

  function removeLine(line, { silent = false } = {}) {
    const store = useCartStore.getState();
    const index = store.lines.findIndex((l) => l.id === line.id);
    store.remove(line.id);
    if (silent) return;
    toast.undo(t('customer.cart.removed', { name: line.name }), { label: t('common.undo'), onClick: () => useCartStore.getState().restore(line, index) });
  }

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
          setLastOrderId(table.id, order.id);
          useCartStore.getState().clear();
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
          } else if (code === 'ORDERS_DISABLED') {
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
      <div className="space-y-3 p-4" role="status" aria-label={t('common.loading')}>
        <SkeletonList rows={3} rowClassName="h-24" />
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="flex flex-1 flex-col p-4">
        {back}
        <EmptyState
          icon={ShoppingCart}
          title={t('customer.cart.empty')}
          body={t('customer.cart.emptyHint')}
          action={
            <Link to={base} className={buttonClass({})}>
              {t('customer.cart.backToMenu')}
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex-1 space-y-4 p-4">
        {back}
        <h1 className="text-2xl font-bold">{t('customer.cart.title')}</h1>

        {blockedReason && (
          <Banner tone="warning">
            <span className="flex items-start gap-2">
              {blockedReason === 'offline' && <WifiOff aria-hidden="true" className="mt-1 size-4 shrink-0" />}
              {t(blockedReason === 'offline' ? 'customer.menu.offline' : 'customer.menu.ordersOff')}
            </span>
          </Banner>
        )}
        {hasProblem && <Banner tone="danger">{t('customer.cart.fixLines')}</Banner>}

        <ul className="space-y-3">
          {resolved.map((row) => (
            <CartLine key={row.line.id} row={row} flagged={flagged.has(row.line.menuItemId)} onRemoved={removeLine} />
          ))}
        </ul>

        <Textarea
          label={t('customer.cart.tableNote')}
          hint={t('customer.cart.tableNoteHint')}
          rows={2}
          maxLength={200}
          value={tableNote}
          onChange={(e) => useCartStore.getState().setTableNote(e.target.value)}
        />

        {totals && (
          <Card>
            <dl className="space-y-1 text-base">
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
              <div className="flex justify-between border-t border-border pt-2 text-xl font-bold">
                <dt>{t('common.total')}</dt>
                <dd>
                  <Money paisa={totals.total} />
                </dd>
              </div>
            </dl>
            <p className="mt-2 text-sm text-text-2">{t('customer.cart.estimateNote')}</p>
          </Card>
        )}
      </div>

      <div className="sticky bottom-0 z-sticky border-t border-border bg-surface pb-safe">
        <div className="space-y-2 p-4">
          {failure && <Banner tone="danger">{failure.message}</Banner>}
          <Button size="lg" className="w-full" loading={place.isPending} disabled={Boolean(blockedReason) || hasProblem || !totals} onClick={submit}>
            {failure?.retry ? t('customer.cart.retry') : t('customer.cart.send')}
          </Button>
        </div>
      </div>
    </div>
  );
}
