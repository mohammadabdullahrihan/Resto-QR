import { AlertTriangle, Check, CheckCheck, Clock, Flame, Hourglass, Printer, StickyNote } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { tableTitle } from '../../lib/tableTitle.js';
import { Button, cx } from '../../components/ui/index.js';
import { elapsedSeconds, mmss } from '../../lib/format.js';
import DishPhoto, { useDishPhotos } from '../../components/staff/DishPhoto.jsx';

// docs/02 §4.4 timers: green < 8 min, amber 8–15, red > 15 (constants until they become restaurant settings).
const WARN_AFTER_S = 8 * 60;
const LATE_AFTER_S = 15 * 60;

// Whole class names so Tailwind can see them. The tones use the theme's own success / warning / danger colours, so they read in
// light and dark. A ticket that needs attention changes its edge: a plain line while ok, a dashed edge when it may be late, a
// solid heavier edge when late (03 §1.4: never colour alone). An icon and words go with the timer.
const TONES = {
  ok: { border: 'border border-border-soft', head: 'bg-surface-2', text: 'text-success', Icon: Clock, word: null },
  warn: { border: 'border-2 border-dashed border-warning', head: 'bg-warning-bg', text: 'text-warning', Icon: Hourglass, word: 'kitchen.mayBeLate' },
  late: { border: 'border-2 border-solid border-danger', head: 'bg-danger-bg', text: 'text-danger', Icon: AlertTriangle, word: 'kitchen.late' },
};

const STEP_S = 3 * 60; // five steps fill in 15 minutes
const BAR = { ok: 'bg-success', warn: 'bg-warning', late: 'bg-danger' };

const toneFor = (seconds) => (seconds >= LATE_AFTER_S ? 'late' : seconds >= WARN_AFTER_S ? 'warn' : 'ok');

/** One kitchen ticket: order no, table, timer, item lines (big quantity, notes highlighted), and the one big action. */
export default function Ticket({ order, now, online, busy, onAdvance, onItemReady, onPrint }) {
  const { t } = useTranslation();
  const photos = useDishPhotos();
  const seconds = elapsedSeconds(order.confirmedAt ?? order.placedAt, now);
  // A ready ticket is waiting for the waiter, not for the kitchen: it never counts as late here.
  const tone = order.status === 'ready' ? 'ok' : toneFor(seconds);
  const late = tone === 'late';
  const { Icon: ToneIcon, word } = TONES[tone];
  const action = { confirmed: ['start', 'startAria', Flame], preparing: ['ready', 'readyAria', CheckCheck] }[order.status];
  const ActionIcon = action?.[2];
  const canTick = online && order.status !== 'ready';

  return (
    <article
      aria-label={t('kitchen.ticket', { orderNo: order.orderNo })}
      className={cx(
        'overflow-hidden rounded-2xl bg-surface text-text elevate-soft',
        TONES[tone].border,
        late && 'animate-late',
        order.status === 'confirmed' && 'animate-new-order',
      )}
    >
      <header className={cx('flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3', TONES[tone].head)}>
        <span className="text-2xl font-bold tabular-nums">{t('kitchen.orderNo', { orderNo: order.orderNo })}</span>
        {order.tableLabel && <span className="rounded-lg bg-surface px-2.5 py-0.5 text-lg font-bold">{tableTitle(t, 'kitchen.table', order.tableLabel)}</span>}
        <span className={cx('ml-auto inline-flex items-center gap-1.5 text-xl font-bold tabular-nums', TONES[tone].text)}>
          <ToneIcon aria-hidden="true" className="size-5" />
          <span aria-hidden="true">{mmss(seconds)}</span>
          <span className="sr-only">{t('kitchen.elapsed', { time: mmss(seconds) })}</span>
        </span>
        {order.status === 'confirmed' && (
          <span data-testid="fresh-chip" className="rounded-full border-2 border-text px-2.5 text-base font-bold">
            {t('kitchen.new')}
          </span>
        )}
        {word && (
          <p data-level={tone} className={cx('text-lg font-bold', TONES[tone].text)}>
            {t(word)}
          </p>
        )}
      </header>

      <div aria-hidden="true" className="flex gap-1 px-4 pt-3">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={cx('h-1.5 flex-1 rounded-full', order.status !== 'ready' && seconds >= n * STEP_S - STEP_S / 2 ? BAR[tone] : 'bg-surface-2')} />
        ))}
      </div>

      <div className="p-4">
        <ul className="divide-y divide-border-soft">
          {order.items.map((item) => {
            const done = item.status === 'ready';
            return (
              <li key={item.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <span
                  className={cx(
                    'flex h-10 min-w-12 shrink-0 items-center justify-center rounded-lg px-2 text-xl font-bold tabular-nums',
                    done ? 'bg-surface-2 text-success' : 'bg-text text-surface',
                  )}
                >
                  {item.qty}×
                </span>
                <DishPhoto id={item.menuItemId} photos={photos} className={cx(done && 'opacity-60')} />
                <div className="min-w-0 flex-1">
                  <p className={cx('text-xl font-bold', done && 'text-text-2 line-through')}>{item.name}</p>
                  {item.variant && <p className="text-base font-medium text-text-2">{item.variant}</p>}
                  {item.note && (
                    <p className="mt-2 flex items-start gap-2 rounded-lg bg-warning-bg p-2.5 text-lg font-bold text-warning">
                      <StickyNote aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                      {item.note}
                    </p>
                  )}
                </div>
                {done ? (
                  <span className="flex size-12 shrink-0 items-center justify-center text-success" role="img" aria-label={t('kitchen.itemDone', { name: item.name })}>
                    <Check aria-hidden="true" className="size-6" />
                  </span>
                ) : (
                  canTick && (
                    <Button variant="secondary" size="lg" icon className="shrink-0" aria-label={t('kitchen.itemReady', { name: item.name })} onClick={() => onItemReady(order, item)}>
                      <Check aria-hidden="true" className="size-5" />
                    </Button>
                  )
                )}
              </li>
            );
          })}
        </ul>

        {order.tableNote && (
          <p className="mt-3 flex items-start gap-2 rounded-lg bg-warning-bg p-2.5 text-lg font-medium text-warning">
            <StickyNote aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            <span>
              <span className="font-bold">{t('kitchen.tableNote')}</span> {order.tableNote}
            </span>
          </p>
        )}

        {order.pending && <p className="mt-3 text-base text-warning">{t('kitchen.queued')}</p>}
        <div className="mt-4 flex gap-2">
          <Button variant="secondary" size="lg" className="shrink-0" onClick={() => onPrint(order)} aria-label={t('kitchen.print.tokenAria', { orderNo: order.orderNo })}>
            <Printer aria-hidden="true" className="size-5" />
            {t('kitchen.print.token')}
          </Button>
          {action && (
            <Button size="lg" className="min-w-0 flex-1" loading={busy} onClick={() => onAdvance(order)} aria-label={t(`kitchen.${action[1]}`, { orderNo: order.orderNo })}>
              <ActionIcon aria-hidden="true" className="size-6" />
              {t(`kitchen.${action[0]}`)}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}
