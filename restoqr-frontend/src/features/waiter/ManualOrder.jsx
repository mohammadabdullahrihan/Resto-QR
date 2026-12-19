import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, SendHorizontal, UtensilsCrossed } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Card, cx, EmptyState, Input, Money, SkeletonList, Stepper, Textarea, toast } from '../../components/ui/index.js';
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
  if (loading) return <SkeletonList rows={4} rowClassName="h-16" />;
  if (!tableList.length) return <EmptyState icon={UtensilsCrossed} title={t('waiter.manual.noTables')} />;

  const stale = tables.data?.fromCache || menu.data?.fromCache;

  return (
    <section>
      <h1 className="mb-4 text-2xl font-bold">{t('waiter.manual.title')}</h1>
      {stale && (
        <Banner tone="info" className="mb-3">
          {t('waiter.manual.cached')}
        </Banner>
      )}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <div>
            <h2 className="mb-2 text-xl font-bold">{t('waiter.manual.pickTable')}</h2>
            {sections.map(([section, list]) => (
              <div key={section} role="group" aria-label={section || t('waiter.tables.noSection')} className="mb-3">
                <p className="mb-1 text-sm text-text-2">{section || t('waiter.tables.noSection')}</p>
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
                          'inline-flex min-h-12 min-w-16 items-center justify-center gap-1 rounded-md border px-3 text-base font-medium',
                          on ? 'border-2 border-primary bg-surface-2 font-bold text-text' : 'border-border-strong bg-surface text-text-2 hover:bg-surface-2',
                        )}
                      >
                        {on && <Check aria-hidden="true" className="size-4" />}
                        {tb.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <div>
            <h2 className="mb-2 text-xl font-bold">{t('waiter.manual.pickItems')}</h2>
            {menu.data && <MenuPicker menu={menu.data} onPick={(item, variant) => setLines((ls) => addToLines(ls, item, variant))} />}
          </div>
        </div>

        <div>
          <h2 ref={cartHeadingRef} tabIndex={-1} className="mb-2 text-xl font-bold">
            {t('waiter.manual.cart')}
          </h2>
          <RemovedBar pending={pending} onUndo={undo} className="mb-3" />
          {lines.length === 0 ? (
            <p className="rounded-lg border border-border bg-surface p-4 text-text-2">{t('waiter.manual.cartEmpty')}</p>
          ) : (
            <ul ref={listRef} className="space-y-3" aria-label={t('waiter.manual.cart')}>
              {lines.map((line, index) => (
                <li key={line.key} data-line-key={line.key}>
                  <Card>
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-medium">{nameOfLine(line)}</p>
                        {line.variantName && <p className="text-text-2">{line.variantName}</p>}
                      </div>
                      <Stepper
                        value={line.qty}
                        onChange={(qty) => setLines((ls) => ls.map((l) => (l.key === line.key ? { ...l, qty } : l)))}
                        onRemove={() => remove(line, index)}
                        label={t('waiter.review.qtyOf', { name: nameOfLine(line) })}
                      />
                      <Money paisa={line.unitPrice * line.qty} className="min-w-16 text-right text-lg font-medium" />
                    </div>
                    <div className="mt-2">
                      <Input
                        label={t('waiter.review.note')}
                        maxLength={120}
                        value={line.note}
                        onChange={(e) => setLines((ls) => ls.map((l) => (l.key === line.key ? { ...l, note: e.target.value } : l)))}
                      />
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3">
            <Textarea label={t('waiter.manual.tableNote')} hint={t('common.optional')} maxLength={200} value={tableNote} onChange={(e) => setTableNote(e.target.value)} />
          </div>

          {totals && (
            <Card className="mt-3">
              <dl className="space-y-1">
                <Line label={t('common.subtotal')} paisa={totals.subtotal} />
                {pct && <Line label={t('common.vat')} paisa={totals.vat} />}
                {pct && <Line label={t('common.serviceCharge')} paisa={totals.serviceCharge} />}
                {pct && <Line label={t('common.total')} paisa={totals.total} strong />}
              </dl>
              <p className="mt-2 text-sm text-text-2">{t('waiter.review.estimate')}</p>
            </Card>
          )}

          <Button size="lg" className="mt-4 w-full" disabled={!tableId || lines.length === 0} loading={sending} onClick={submit}>
            <SendHorizontal aria-hidden="true" className="size-5" />
            {t('waiter.manual.send')}
          </Button>
          {(!tableId || lines.length === 0) && <p className="mt-2 text-sm text-text-2">{t('waiter.manual.needs')}</p>}
        </div>
      </div>
    </section>
  );
}

function Line({ label, paisa, strong = false }) {
  return (
    <div className={cx('flex items-center justify-between gap-2', strong ? 'text-lg font-bold' : 'text-text-2')}>
      <dt>{label}</dt>
      <dd>
        <Money paisa={paisa} />
      </dd>
    </div>
  );
}
