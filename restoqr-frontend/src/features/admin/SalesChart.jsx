import { useTranslation } from 'react-i18next';
import { formatTaka } from '../../lib/money.js';
import { PriceTag, Skeleton } from '../../components/ui/index.js';
import { EASE, m } from '../../components/motion/index.js';
import { dayLabel } from './ops/helpers.js';

// One drawing, no chart library: seven bars on a 560 x 150 canvas, a slot of 80 per day. One hue: today in the brand colour,
// the other days in a neutral grey, two faint dashed rules and a 1px baseline, no axis lines, no legend. Colours are token
// classes (fill-*, stroke-*), so it follows the theme. The picture is decorative (aria-hidden): the same numbers are in the
// visible summary above it and in a screen-reader list below it.
const SLOT = 80;
const BAR = 40;
const TOP = 10;
const BASE = 140;
const PLOT = BASE - TOP;
const SLOTS = 7;

const weekday = (lng) => new Intl.DateTimeFormat(lng === 'en' ? 'en-GB' : 'bn-BD', { weekday: 'short', timeZone: 'UTC' });
const dayName = (fmt, date) => fmt.format(new Date(`${date}T12:00:00Z`));

/** The frame: two dashed rules and the baseline, then whatever bars the caller passes. */
function Frame({ slots, testId, children }) {
  const width = SLOT * slots;
  return (
    <svg data-testid={testId} aria-hidden="true" focusable="false" viewBox={`0 0 ${width} 150`} width={width} height="150" className="h-auto w-full">
      <path d={`M0 ${TOP}H${width}M0 ${TOP + PLOT / 2}H${width}`} className="fill-none stroke-border-soft" strokeWidth="1" strokeDasharray="3 4" />
      {children}
      <path d={`M0 ${BASE}H${width}`} className="fill-none stroke-border" strokeWidth="1" />
    </svg>
  );
}

/**
 * "Sales, last 7 days". `days` is the report's own `byDay` (server numbers, one entry per day, integer paisa).
 * Bars are scaled to the best day; the last one (today) is the brand colour. A week without sales keeps its frame: the zero
 * line is drawn with the day names and one sentence, not an illustration.
 */
export default function SalesChart({ days, loading = false, unavailable = false }) {
  const { t, i18n } = useTranslation();
  const fmt = weekday(i18n.language);

  if (loading) return <Skeleton className="h-48 w-full" />;
  if (unavailable) return <p className="py-8 text-center text-text-2">{t('ops.dashboard.chart.unavailable')}</p>;

  const total = days.reduce((n, d) => n + d.gross, 0);
  const orders = days.reduce((n, d) => n + d.orders, 0);
  const slots = days.length || SLOTS;
  const labels = (
    <div aria-hidden="true" className="flex text-center text-caption text-text-2">
      {days.map((d, i) => (
        <span key={d.date} className={i === days.length - 1 ? 'min-w-0 flex-1 font-bold text-text' : 'min-w-0 flex-1'}>
          {dayName(fmt, d.date)}
        </span>
      ))}
    </div>
  );

  if (!days.length || (total === 0 && orders === 0)) {
    return (
      <div className="space-y-3">
        <div>
          <p className="type-meta">{t('ops.dashboard.chart.total')}</p>
          <PriceTag paisa={0} size="xl" />
        </div>
        <Frame slots={slots} testId="sales-chart-empty" />
        {labels}
        <p className="text-sm text-text-2">{t('ops.dashboard.chart.empty')}</p>
      </div>
    );
  }

  const max = Math.max(...days.map((d) => d.gross), 1);
  const best = days.reduce((a, d) => (d.gross > a.gross ? d : a), days[0]);
  const summary = t('ops.dashboard.chart.summary', { total: formatTaka(total), day: dayLabel(best.date), best: formatTaka(best.gross) });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-2">
        <div>
          <p className="type-meta">{t('ops.dashboard.chart.total')}</p>
          <PriceTag paisa={total} size="xl" />
        </div>
        <div>
          <p className="type-meta">{t('ops.dashboard.chart.best')}</p>
          <p className="type-label tabular-nums">
            {dayLabel(best.date)} · {formatTaka(best.gross)}
          </p>
        </div>
      </div>

      <div>
        <Frame slots={days.length} testId="sales-chart">
          {days.map((d, i) => {
            const h = d.gross > 0 ? Math.max(4, Math.round((d.gross / max) * PLOT)) : 2;
            const today = i === days.length - 1;
            // The bars grow up from the baseline one after another (an SVG attribute tween on seven shapes, once on arrival and when a figure changes).
            return (
              <m.rect
                key={d.date}
                x={i * SLOT + (SLOT - BAR) / 2}
                width={BAR}
                rx={6}
                className={today ? 'fill-primary' : 'fill-border'}
                initial={{ y: BASE, height: 0 }}
                animate={{ y: BASE - h, height: h }}
                transition={{ duration: 0.6, ease: EASE, delay: 0.25 + i * 0.05 }}
              />
            );
          })}
        </Frame>
        {labels}
      </div>

      <p className="sr-only">{summary}</p>
      <ul className="sr-only" aria-label={t('ops.dashboard.chart.title')}>
        {days.map((d) => (
          <li key={d.date}>
            {dayLabel(d.date)}: {formatTaka(d.gross)}, {t('ops.dashboard.chart.orders', { count: d.orders })}
          </li>
        ))}
      </ul>
    </div>
  );
}
