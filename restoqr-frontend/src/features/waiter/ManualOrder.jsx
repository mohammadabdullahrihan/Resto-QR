import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, SendHorizontal, UtensilsCrossed } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import PageHeader from '../../components/PageHeader.jsx';
import BackLink from '../../components/staff/BackLink.jsx';
import { Banner, Button, buttonClass, Card, cx, EmptyState, Illustration, Input, LoadingStatus, Money, PriceTag, Skeleton, Stepper, Textarea, toast } from '../../components/ui/index.js';
import { errorMessage, isNetworkError } from '../../lib/errors.js';
import { db } from '../../lib/offlineDb.js';
import { computeTotals } from '../../lib/pricing.js';
import { enqueue, flush } from '../../lib/syncQueue.js';
import { registerWaiterSenders } from '../../lib/waiterSenders.js';
import { useFloorRestaurant, useStaffMenu, useTables } from './api.js';
import MenuPicker from './MenuPicker.jsx';
import { addToLines, toApiItems } from './orderUtils.js';
import RemovedBar from './RemovedBar.jsx';
import { m, SPRING } from '../../components/motion/index.js';
import { useNames } from './useLineName.js';
import { useUndoRemove } from './useUndoRemove.js';

const INBOX = '/staff/waiter';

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

  // A table's sheet on the tables screen links here with ?table=<id>: that table starts selected (checked against the list below).
  const [params] = useSearchParams();
  const [tableId, setTableId] = useState(() => params.get('table') ?? '');
  const [lines, setLines] = useState([]);
  const [tableNote, setTableNote] = useState('');
  const [attemptId] = useState(() => crypto.randomUUID());
  const [sending, setSending] = useState(false);
  const [lastAdded, setLastAdded] = useState(''); // spoken to screen readers: the cart is a separate column, so a tap on a dish has no other feedback
  const listRef = useRef(null);
  const cartHeadingRef = useRef(null);
  const { nameOfItem, nameOfLine } = useNames(menu.data?.items);
  const { remove, pending, undo } = useUndoRemove({ lines, setLines, nameOf: nameOfLine, listRef, fallbackRef: cartHeadingRef });

  const tableList = useMemo(() => tables.data?.items ?? [], [tables.data]);
  const chosen = tableList.some((x) => x.id === tableId) ? tableId : ''; // a ?table= that is not in the list selects nothing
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
    if (sending || !chosen || !lines.length) return;
    setSending(true);
    registerWaiterSenders();
    try {
      const table = tableList.find((x) => x.id === chosen);
      const clientId = await enqueue('order', {
        clientOrderId: attemptId,
        tableId: chosen,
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

  // Every state, not only the form, starts with the way back (a failed or empty screen must never be a dead end).
  const back = <BackLink to={INBOX}>{t('waiter.manual.back')}</BackLink>;
  if (noCache) {
    return (
      <section>
        {back}
        <EmptyState icon={UtensilsCrossed} title={t('waiter.manual.noCache')} action={<Button onClick={() => { tables.refetch(); menu.refetch(); }}>{t('common.retry')}</Button>} />
      </section>
    );
  }
  if (failed) {
    return (
      <section>
        {back}
        <Banner tone="danger" action={<Button variant="secondary" onClick={() => failed.refetch()}>{t('common.retry')}</Button>}>
          {errorMessage(t, failed.error)}
        </Banner>
      </section>
    );
  }
  if (loading) {
    return (
      <section>
        {back}
        <ManualSkeleton />
      </section>
    );
  }
  if (!tableList.length) {
    return (
      <section>
        {back}
        <EmptyState icon={UtensilsCrossed} illustration={<Illustration name="table" />} title={t('waiter.manual.noTables')} />
      </section>
    );
  }

  const stale = tables.data?.fromCache || menu.data?.fromCache;
  const itemTotal = lines.reduce((n, l) => n + l.qty, 0);
  const needs = !chosen || lines.length === 0;

  return (
    <section className="pb-32">
      {back}
      <PageHeader title={t('waiter.manual.title')} />
      {stale && (
        <Banner tone="info" className="mb-3">
          {t('waiter.manual.cached')}
        </Banner>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-4">
          <Card as="section" padding="lg">
            <Heading>{t('waiter.manual.pickTable')}</Heading>
            {sections.map(([section, list]) => (
              <div key={section} role="group" aria-label={section || t('waiter.tables.noSection')} className="mb-4 last:mb-0">
                <p className="mb-2 type-meta">{section || t('waiter.tables.noSection')}</p>
                <div className="flex flex-wrap gap-2">
                  {list.map((tb) => {
                    const on = tb.id === chosen;
                    return (
                      <button
                        key={tb.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setTableId(tb.id)}
                        className={cx(
                          'inline-flex min-h-14 min-w-16 items-center justify-center gap-1 rounded-xl border-2 px-4 text-lg transition-ui active:translate-y-px',
                          on ? 'border-primary bg-surface font-bold text-text' : 'border-border bg-surface font-medium text-text hover:border-border-strong hover:bg-surface-2',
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
            <Heading>{t('waiter.manual.pickItems')}</Heading>
            {menu.data && (
              <MenuPicker
                menu={menu.data}
                onPick={(item, variant) => {
                  setLines((ls) => addToLines(ls, item, variant));
                  setLastAdded(t('waiter.review.added', { name: variant ? `${nameOfItem(item)} · ${variant.name}` : nameOfItem(item) }));
                }}
              />
            )}
            <p role="status" className="sr-only">
              {lastAdded}
            </p>
          </Card>
        </div>

        <div className="min-w-0 space-y-3">
          <Card as="section" padding="lg" variant="flat">
            <Heading headingRef={cartHeadingRef}>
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

      <div className="fixed inset-x-0 bottom-0 z-sticky border-t border-border-soft bg-surface p-3 pb-safe">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-1">
          <div className="min-w-0 flex-1">
            {needs ? (
              <p id="manual-needs" className="text-sm text-text-2">
                {t('waiter.manual.needs')}
              </p>
            ) : (
              <p className="flex flex-wrap items-baseline gap-x-3">
                {/* The count pops when a dish is added (the key restarts the little scale-down; reduced motion: none). */}
                <m.span key={itemTotal} initial={{ scale: 1.15 }} animate={{ scale: 1 }} transition={SPRING} className="inline-block text-text-2">
                  {t('waiter.order.items', { count: itemTotal })}
                </m.span>
                {totals && <PriceTag paisa={pct ? totals.total : totals.subtotal} size="lg" />}
              </p>
            )}
          </div>
          <Link to={INBOX} className={buttonClass({ variant: 'ghost', size: 'lg' })}>
            {t('common.cancel')}
          </Link>
          <Button size="lg" disabled={needs} loading={sending} onClick={submit} aria-describedby={needs ? 'manual-needs' : undefined}>
            <SendHorizontal aria-hidden="true" className="size-5" />
            {t('waiter.manual.send')}
          </Button>
        </div>
      </div>
    </section>
  );
}

/** A section heading; `headingRef` lets the cart heading take focus when its last line is removed. */
function Heading({ headingRef, children }) {
  return (
    <h2 ref={headingRef} tabIndex={headingRef ? -1 : undefined} className="mb-3 type-heading">
      {children}
    </h2>
  );
}

/** The real two columns: the table picker and the menu on the left, the cart on the right. */
function ManualSkeleton() {
  return (
    <LoadingStatus>
      <Skeleton className="mb-6 h-9 w-48" />
      <div aria-hidden="true" className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="surface-card space-y-3 p-5">
            <Skeleton className="h-6 w-36" />
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className="h-14 w-16" />
              ))}
            </div>
          </div>
          <div className="surface-card space-y-3 p-5">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        </div>
        <div className="surface-flat space-y-3 p-5">
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-16 w-full" />
        </div>
      </div>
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
