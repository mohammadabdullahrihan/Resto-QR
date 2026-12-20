import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Armchair, Check, SendHorizontal, ShoppingBag, SquarePlus, UtensilsCrossed } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import PageHeader from '../../components/PageHeader.jsx';
import { Banner, Button, Card, cx, EmptyState, IconTile, Illustration, Input, LoadingStatus, Money, PriceTag, Skeleton, Stepper, Textarea, toast } from '../../components/ui/index.js';
import { errorMessage, isNetworkError } from '../../lib/errors.js';
import { db } from '../../lib/offlineDb.js';
import { computeTotals } from '../../lib/pricing.js';
import { enqueue, flush } from '../../lib/syncQueue.js';
import { registerWaiterSenders } from '../../lib/waiterSenders.js';
import { useFloorRestaurant, useStaffMenu, useTables } from './api.js';
import MenuPicker from './MenuPicker.jsx';
import { addToLines, toApiItems } from './orderUtils.js';
import RemovedBar from './RemovedBar.jsx';
import { useNames } from './useLineName.js';
import { useUndoRemove } from './useUndoRemove.js';

/**
 * W3: take an order for a table. It always goes through the outbox (docs/02 §4.3): online it is sent at once, offline
 * it waits and the screen says so. The order's clientOrderId is made here and never changes, so a retry can never
 * create a second order.
 */
export default function ManualOrder() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const tables = useTables();
  const menu = useStaffMenu();
  const restaurant = useFloorRestaurant();

  const [tableId, setTableId] = useState('');
  const [lines, setLines] = useState([]);
  const [tableNote, setTableNote] = useState('');
  const [attemptId] = useState(() => crypto.randomUUID());
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);
  const cartHeadingRef = useRef(null);
  const { nameOfLine } = useNames(menu.data?.items);
  const { remove, pending, undo } = useUndoRemove({ lines, setLines, nameOf: nameOfLine, listRef, fallbackRef: cartHeadingRef });

  const tableList = useMemo(() => tables.data?.items ?? [], [tables.data]);
  const sections = useMemo(() => {
    const bySection = new Map();
    for (const tb of tableList) {
      const key = tb.section ?? '';
      bySection.set(key, [...(bySection.get(key) ?? []), tb]);
    }
    return [...bySection.entries()];
  }, [tableList]);

  const pct = restaurant.data?.restaurant;
  const totals = useMemo(() => {
    if (!lines.length) return null;
    try {
      return computeTotals(lines, pct?.vatPercent ?? 0, pct?.serviceChargePercent ?? 0);
    } catch {
      return null;
    }
  }, [lines, pct]);

  // Nothing cached and no connection: say what to do instead of showing an empty form.
  const noCache = [tables, menu].some((q) => q.isError && isNetworkError(q.error));
  const loading = (tables.isPending || menu.isPending) && !noCache;
  const failed = [tables, menu].find((q) => q.isError && !isNetworkError(q.error));

  async function submit() {
    if (sending || !tableId || !lines.length) return;
    setSending(true);
    registerWaiterSenders();
    try {
      const table = tableList.find((x) => x.id === tableId);
      const clientId = await enqueue('order', {
        clientOrderId: attemptId,
        tableId,
        items: toApiItems(lines),
        ...(tableNote.trim() && { tableNote: tableNote.trim() }),
        meta: { tableLabel: table?.label ?? null, lines: lines.map((l) => ({ name: l.name, variant: l.variantName, qty: l.qty })) },
      });
      await flush();
      let row = await db.outbox.where('clientId').equals(clientId).first();
      if (row?.status === 'pending' && row.attempts === 0 && navigator.onLine) {
        await flush(); // a pass that started before this row existed may have skipped it
        row = await db.outbox.where('clientId').equals(clientId).first();
      }
      if (!row) toast.success(t('waiter.manual.sent'));
      else if (row.status === 'failed') toast.error(errorMessage(t, { code: row.error?.code }));
      else toast.info(t('waiter.manual.queued'));
      navigate('/staff/waiter');
    } catch (e) {
      toast.error(errorMessage(t, e));
      setSending(false);
    }
  }

  if (noCache) return <EmptyState icon={UtensilsCrossed} title={t('waiter.manual.noCache')} action={<Button onClick={() => { tables.refetch(); menu.refetch(); }}>{t('common.retry')}</Button>} />;
  if (failed) {
    return (
      <Banner tone="danger" action={<Button variant="secondary" onClick={() => failed.refetch()}>{t('common.retry')}</Button>}>
        {errorMessage(t, failed.error)}
      </Banner>
    );
  }
  if (loading) return <ManualSkeleton />;
  if (!tableList.length) return <EmptyState icon={UtensilsCrossed} illustration={<Illustration name="table" />} title={t('waiter.manual.noTables')} />;

  const stale = tables.data?.fromCache || menu.data?.fromCache;
  const itemTotal = lines.reduce((n, l) => n + l.qty, 0);
  const needs = !tableId || lines.length === 0;

  return (
    <section className="pb-32">
      <PageHeader icon={SquarePlus} title={t('waiter.manual.title')} />
      {stale && (
        <Banner tone="info" className="mb-3">
          {t('waiter.manual.cached')}
        </Banner>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <Card as="section" padding="lg">
            <Heading icon={Armchair}>{t('waiter.manual.pickTable')}</Heading>
            {sections.map(([section, list]) => (
              <div key={section} role="group" aria-label={section || t('waiter.tables.noSection')} className="mb-4 last:mb-0">
                <p className="mb-2 type-meta">{section || t('waiter.tables.noSection')}</p>
                <div className="flex flex-wrap gap-2">
                  {list.map((tb) => {
                    const on = tb.id === tableId;
                    return (
                      <button
                        key={tb.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setTableId(tb.id)}
                        className={cx(
                          'inline-flex min-h-14 min-w-16 items-center justify-center gap-1 rounded-xl border-2 px-4 text-lg transition-ui active:translate-y-px',
                          on ? 'border-primary bg-brand-soft font-bold text-brand-soft-fg shadow-sm' : 'border-border bg-surface font-medium text-text shadow-sm hover:border-border-strong hover:bg-surface-2',
                        )}
                      >
                        {on && <Check aria-hidden="true" className="size-5" />}
                        {tb.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </Card>
          <Card as="section" padding="lg">
            <Heading icon={UtensilsCrossed}>{t('waiter.manual.pickItems')}</Heading>
            {menu.data && <MenuPicker menu={menu.data} onPick={(item, variant) => setLines((ls) => addToLines(ls, item, variant))} />}
          </Card>
        </div>

        <div className="min-w-0 space-y-3">
          <Card as="section" padding="lg" variant="raised">
            <Heading icon={ShoppingBag} headingRef={cartHeadingRef}>
              {t('waiter.manual.cart')}
            </Heading>
            <RemovedBar pending={pending} onUndo={undo} className="mb-3" />
            {lines.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border bg-surface-2 p-4 text-center text-text-2">{t('waiter.manual.cartEmpty')}</p>
            ) : (
              <ul ref={listRef} className="space-y-3" aria-label={t('waiter.manual.cart')}>
                {lines.map((line, index) => (
                  <li key={line.key} data-line-key={line.key} className="surface-flat p-3">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="type-subheading text-text">{nameOfLine(line)}</p>
                        {line.variantName && <p className="type-meta">{line.variantName}</p>}
                      </div>
                      <PriceTag paisa={line.unitPrice * line.qty} className="pt-1" />
                    </div>
                    <Stepper
                      className="mt-2"
                      value={line.qty}
                      onChange={(qty) => setLines((ls) => ls.map((l) => (l.key === line.key ? { ...l, qty } : l)))}
                      onRemove={() => remove(line, index)}
                      label={t('waiter.review.qtyOf', { name: nameOfLine(line) })}
                    />
                    <div className="mt-2">
                      <Input
                        label={t('waiter.review.note')}
                        maxLength={120}
                        value={line.note}
                        onChange={(e) => setLines((ls) => ls.map((l) => (l.key === line.key ? { ...l, note: e.target.value } : l)))}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4">
              <Textarea label={t('waiter.manual.tableNote')} hint={t('common.optional')} maxLength={200} value={tableNote} onChange={(e) => setTableNote(e.target.value)} />
            </div>

            {totals && (
              <div className="mt-4 border-t border-dashed border-border pt-3">
                <dl className="space-y-1">
                  <Line label={t('common.subtotal')} paisa={totals.subtotal} />
                  {pct && <Line label={t('common.vat')} paisa={totals.vat} />}
                  {pct && <Line label={t('common.serviceCharge')} paisa={totals.serviceCharge} />}
                  {pct && <Line label={t('common.total')} paisa={totals.total} strong />}
                </dl>
                <p className="mt-2 text-sm text-text-2">{t('waiter.review.estimate')}</p>
              </div>
            )}
          </Card>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-border-soft bg-surface p-3 pb-safe shadow-lg">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-1">
          <div className="min-w-0 flex-1">
            {needs ? (
              <p className="text-sm text-text-2">{t('waiter.manual.needs')}</p>
            ) : (
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span className="text-text-2">{t('waiter.order.items', { count: itemTotal })}</span>
                {totals && <PriceTag paisa={pct ? totals.total : totals.subtotal} size="lg" />}
              </p>
            )}
          </div>
          <Button size="lg" disabled={needs} loading={sending} onClick={submit}>
            <SendHorizontal aria-hidden="true" className="size-5" />
            {t('waiter.manual.send')}
          </Button>
        </div>
      </div>
    </section>
  );
}

/** A section heading with its icon tile; `headingRef` lets the cart heading take focus when its last line is removed. */
function Heading({ icon, headingRef, children }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <IconTile icon={icon} size="sm" />
      <h2 ref={headingRef} tabIndex={headingRef ? -1 : undefined} className="type-heading">
        {children}
      </h2>
    </div>
  );
}

function ManualSkeleton() {
  return (
    <LoadingStatus className="space-y-4">
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-36 w-full rounded-2xl" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </LoadingStatus>
  );
}

function Line({ label, paisa, strong = false }) {
  return (
    <div className={cx('flex items-center justify-between gap-2', strong ? 'text-lg font-bold text-text' : 'text-text-2')}>
      <dt>{label}</dt>
      <dd>
        <Money paisa={paisa} />
      </dd>
    </div>
  );
}
