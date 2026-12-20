import { AlertTriangle, Armchair, Check, CheckCheck, Clock, Flame, Hourglass, Sparkles, StickyNote } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, cx } from '../../components/ui/index.js';
import { elapsedSeconds, mmss } from '../../lib/format.js';

// docs/02 §4.4 timers: green < 8 min, amber 8–15, red > 15 (constants until they become restaurant settings).
const WARN_AFTER_S = 8 * 60;
const LATE_AFTER_S = 15 * 60;

// Whole class names so Tailwind can see them. The edge differs by more than colour: ok is a solid bar, warn a dashed
// bar, late a thick border all round (03 §1.4: never colour alone). Icon + words go with the timer (see below).
const TONES = {
  ok: { border: 'border-l-8 border-timer-ok', text: 'text-timer-ok', Icon: Clock, word: null },
  warn: { border: 'border-l-8 border-dashed border-timer-warn', text: 'text-timer-warn', Icon: Hourglass, word: 'kitchen.mayBeLate' },
  late: { border: 'border-4 border-timer-late', text: 'text-timer-late', Icon: AlertTriangle, word: 'kitchen.late' },
};

const toneFor = (seconds) => (seconds >= LATE_AFTER_S ? 'late' : seconds >= WARN_AFTER_S ? 'warn' : 'ok');

/** One kitchen ticket: order no, table, timer, item lines (big quantity, notes highlighted), and the one big action. */
export default function Ticket({ order, now, online, busy, onAdvance, onItemReady }) {
  const { t } = useTranslation();
  const seconds = elapsedSeconds(order.confirmedAt ?? order.placedAt, now);
  const tone = toneFor(seconds);
  const late = tone === 'late';
  const { Icon: ToneIcon, word } = TONES[tone];
  const action = { confirmed: ['start', 'startAria', Flame], preparing: ['ready', 'readyAria', CheckCheck] }[order.status];
  const ActionIcon = action?.[2];
  const canTick = online && order.status !== 'ready';

  return (
    <article
      aria-label={t('kitchen.ticket', { orderNo: order.orderNo })}
      className={cx(
        'overflow-hidden rounded-2xl bg-kds-ticket text-on-board shadow-md ring-1 ring-kds-edge',
        TONES[tone].border,
        late && 'animate-late',
        order.status === 'confirmed' && 'animate-new-order',
      )}
    >
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-kds-ticket-2 px-4 py-3">
        <span className="text-kds-lg font-bold tabular-nums">{t('kitchen.orderNo', { orderNo: order.orderNo })}</span>
        {order.tableLabel && (
          <span className="inline-flex items-center gap-2 rounded-xl bg-kds-board px-3 py-1 text-kds font-bold">
            <Armchair aria-hidden="true" className="size-6" />
            {t('kitchen.table', { label: order.tableLabel })}
          </span>
        )}
        {order.status === 'confirmed' && (
          <span data-testid="fresh-chip" className="inline-flex items-center gap-2 rounded-full border-2 border-on-board px-3 text-lg font-bold">
            <Sparkles aria-hidden="true" className="size-6" />
            {t('kitchen.new')}
          </span>
        )}
        <span className={cx('ml-auto inline-flex items-center gap-2 rounded-xl bg-kds-board px-3 py-1 text-kds font-bold tabular-nums', TONES[tone].text)}>
          <ToneIcon aria-hidden="true" className="size-6" />
          <span aria-hidden="true">{mmss(seconds)}</span>
          <span className="sr-only">{t('kitchen.elapsed', { time: mmss(seconds) })}</span>
        </span>
      </header>
      {word && (
        <p data-level={tone} className={cx('flex items-center gap-2 bg-kds-ticket-2 px-4 pb-3 text-xl font-bold', TONES[tone].text)}>
          {t(word)}
        </p>
      )}

      <div className="p-4">
        <ul className="divide-y divide-kds-edge">
          {order.items.map((item) => {
            const done = item.status === 'ready';
            return (
              <li key={item.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <span
                  className={cx(
                    'flex h-12 min-w-14 shrink-0 items-center justify-center rounded-xl px-2 text-2xl font-bold tabular-nums sm:h-14 sm:min-w-16 sm:text-kds',
                    done ? 'bg-kds-ticket-2 text-timer-ok' : 'bg-on-board text-kds-board',
                  )}
                >
                  {item.qty}×
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cx('text-2xl font-bold sm:text-kds', done && 'line-through')}>{item.name}</p>
                  {item.variant && <p className="text-xl font-medium">{item.variant}</p>}
                  {item.note && (
                    <p className="mt-2 flex items-start gap-2 rounded-xl bg-kds-note-bg p-3 text-xl font-bold text-kds-note-fg">
                      <StickyNote aria-hidden="true" className="mt-1 size-6 shrink-0" />
                      {item.note}
                    </p>
                  )}
                </div>
                {done ? (
                  <span className="flex size-16 shrink-0 items-center justify-center text-timer-ok" role="img" aria-label={t('kitchen.itemDone', { name: item.name })}>
                    <Check aria-hidden="true" className="size-8" />
                  </span>
                ) : (
                  canTick && (
                    <Button variant="secondary" size="kds" icon className="shrink-0" aria-label={t('kitchen.itemReady', { name: item.name })} onClick={() => onItemReady(order, item)}>
                      <Check aria-hidden="true" className="size-6" />
                    </Button>
                  )
                )}
              </li>
            );
          })}
        </ul>

        {order.tableNote && (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-kds-note-bg p-3 text-xl font-medium text-kds-note-fg">
            <StickyNote aria-hidden="true" className="mt-1 size-6 shrink-0" />
            <span>
              <span className="font-bold">{t('kitchen.tableNote')}</span> {order.tableNote}
            </span>
          </p>
        )}

        {order.pending && <p className="mt-3 text-lg text-kds-note-fg">{t('kitchen.queued')}</p>}
        {action && (
          <Button size="kds" className="mt-4 w-full" loading={busy} onClick={() => onAdvance(order)} aria-label={t(`kitchen.${action[1]}`, { orderNo: order.orderNo })}>
            <ActionIcon aria-hidden="true" className="size-7" />
            {t(`kitchen.${action[0]}`)}
          </Button>
        )}
      </div>
    </article>
  );
}
