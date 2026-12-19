import { AlertTriangle, Check, Hourglass, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, cx } from '../../components/ui/index.js';
import { elapsedSeconds, mmss } from '../../lib/format.js';

// docs/02 §4.4 timers: green < 8 min, amber 8–15, red > 15 (constants until they become restaurant settings).
const WARN_AFTER_S = 8 * 60;
const LATE_AFTER_S = 15 * 60;

// Whole class names so Tailwind can see them. The edge differs by more than colour: ok is a solid bar, warn a dashed
// bar, late a thick border all round (03 §1.4: never colour alone). Icon + words go with the timer (see below).
const TONES = {
  ok: { border: 'border-l-8 border-timer-ok', text: 'text-timer-ok', Icon: null, word: null },
  warn: { border: 'border-l-8 border-dashed border-timer-warn', text: 'text-timer-warn', Icon: Hourglass, word: 'kitchen.mayBeLate' },
  late: { border: 'border-4 border-timer-late', text: 'text-timer-late', Icon: AlertTriangle, word: 'kitchen.late' },
};

const toneFor = (seconds) => (seconds >= LATE_AFTER_S ? 'late' : seconds >= WARN_AFTER_S ? 'warn' : 'ok');

/** One kitchen ticket: order no, table, timer, item lines (notes highlighted), and the one big action. */
export default function Ticket({ order, now, online, busy, onAdvance, onItemReady }) {
  const { t } = useTranslation();
  const seconds = elapsedSeconds(order.confirmedAt ?? order.placedAt, now);
  const tone = toneFor(seconds);
  const late = tone === 'late';
  const { Icon: ToneIcon, word } = TONES[tone];
  const action = { confirmed: ['start', 'startAria'], preparing: ['ready', 'readyAria'] }[order.status];
  const canTick = online && order.status !== 'ready';

  return (
    <article
      aria-label={t('kitchen.ticket', { orderNo: order.orderNo })}
      className={cx(
        'rounded-lg bg-kds-ticket p-4 text-on-board',
        TONES[tone].border,
        late && 'animate-late',
        order.status === 'confirmed' && 'animate-new-order',
      )}
    >
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="text-kds-lg font-bold tabular-nums">{t('kitchen.orderNo', { orderNo: order.orderNo })}</span>
        {order.status === 'confirmed' && (
          <span data-testid="fresh-chip" className="inline-flex items-center gap-2 rounded-full border-2 border-on-board px-3 text-lg font-bold">
            <Sparkles aria-hidden="true" className="size-6" />
            {t('kitchen.new')}
          </span>
        )}
        {order.tableLabel && <span className="text-kds font-medium">{t('kitchen.table', { label: order.tableLabel })}</span>}
        <span className={cx('ml-auto flex items-center gap-2 text-kds font-bold tabular-nums', TONES[tone].text)}>
          {ToneIcon && <ToneIcon aria-hidden="true" className="size-6" />}
          <span aria-hidden="true">{mmss(seconds)}</span>
          <span className="sr-only">{t('kitchen.elapsed', { time: mmss(seconds) })}</span>
        </span>
      </header>
      {word && (
        <p data-level={tone} className={cx('mt-1 text-lg font-medium', TONES[tone].text)}>
          {t(word)}
        </p>
      )}

      <ul className="mt-3 space-y-3">
        {order.items.map((item) => {
          const done = item.status === 'ready';
          return (
            <li key={item.id} className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className={cx('text-kds font-bold', done && 'line-through')}>
                  <span className="tabular-nums">{item.qty}</span> × {item.name}
                </p>
                {item.variant && <p className="text-xl">{item.variant}</p>}
                {item.note && <p className="mt-1 rounded-md bg-kds-note-bg p-2 text-xl font-medium text-kds-note-fg">{item.note}</p>}
              </div>
              {done ? (
                <span className="flex size-16 shrink-0 items-center justify-center text-timer-ok" role="img" aria-label={t('kitchen.itemDone', { name: item.name })}>
                  <Check aria-hidden="true" className="size-6" />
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
        <p className="mt-3 rounded-md bg-kds-note-bg p-2 text-xl font-medium text-kds-note-fg">
          <span className="font-bold">{t('kitchen.tableNote')}</span> {order.tableNote}
        </p>
      )}

      {order.pending && <p className="mt-3 text-lg text-kds-note-fg">{t('kitchen.queued')}</p>}
      {action && (
        <Button size="kds" className="mt-4 w-full" loading={busy} onClick={() => onAdvance(order)} aria-label={t(`kitchen.${action[1]}`, { orderNo: order.orderNo })}>
          {t(`kitchen.${action[0]}`)}
        </Button>
      )}
    </article>
  );
}
