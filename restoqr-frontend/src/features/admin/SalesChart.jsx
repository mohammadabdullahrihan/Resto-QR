import { useTranslation } from 'react-i18next';
import { formatTaka } from '../../lib/money.js';
import { EmptyState, Illustration, PriceTag, Skeleton } from '../../components/ui/index.js';
import { dayLabel } from './ops/helpers.js';

// One drawing, no chart library: seven bars on a 560 x 150 canvas, a slot of 80 per day. Colours are token classes
// (fill-*, stroke-*), so it follows the theme. The picture is decorative (aria-hidden): the same numbers are in the
// visible summary above it and in a screen-reader list below it.
const SLOT = 80;
const BAR = 44;
const TOP = 10;
const BASE = 140;
const PLOT = BASE - TOP;

const weekday = (lng) => new Intl.DateTimeFormat(lng === 'en' ? 'en-GB' : 'bn-BD', { weekday: 'short', timeZone: 'UTC' });
const dayName = (fmt, date) => fmt.format(new Date(`${date}T12:00:00Z`));

/**
 * "Sales, last 7 days". `days` is the report's own `byDay` (server numbers, one entry per day, integer paisa).
 * Bars are scaled to the best day; the last one (today) is the solid brand colour.
 */
export default function SalesChart({ days, loading = false, unavailable = false }) {
  const { t, i18n } = useTranslation();
  const fmt = weekday(i18n.language);

  if (loading) return <Skeleton className="h-48 w-full" />;
  if (unavailable) return <p className="py-8 text-center text-text-2">{t('ops.dashboard.chart.unavailable')}</p>;

  const total = days.reduce((n, d) => n + d.gross, 0);
  const orders = days.reduce((n, d) => n + d.orders, 0);
  if (!days.length || (total === 0 && orders === 0)) {
    return <EmptyState illustration={<Illustration name="chart" className="w-32" />} title={t('ops.dashboard.chart.empty')} className="py-4" />;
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
          <p className="type-label">
            {dayLabel(best.date)} · {formatTaka(best.gross)}
          </p>
        </div>
      </div>

      <div>
        <svg data-testid="sales-chart" aria-hidden="true" focusable="false" viewBox={`0 0 ${SLOT * days.length} 150`} width={SLOT * days.length} height="150" className="h-auto w-full">
          <path d={`M0 ${TOP}H${SLOT * days.length}M0 ${TOP + PLOT / 2}H${SLOT * days.length}`} className="fill-none stroke-border-soft" strokeWidth="1" strokeDasharray="3 4" />
          {days.map((d, i) => {
            const h = d.gross > 0 ? Math.max(4, Math.round((d.gross / max) * PLOT)) : 2;
            const today = i === days.length - 1;
            return <rect key={d.date} x={i * SLOT + (SLOT - BAR) / 2} y={BASE - h} width={BAR} height={h} rx={h > 12 ? 8 : 1} className={d.gross === 0 ? 'fill-border' : today ? 'fill-primary' : 'fill-brand-edge'} />;
          })}
          <path d={`M0 ${BASE}H${SLOT * days.length}`} className="fill-none stroke-border-strong" strokeWidth="1.5" />
        </svg>
        <div aria-hidden="true" className="flex text-center text-caption text-text-2">
          {days.map((d, i) => (
            <span key={d.date} className={i === days.length - 1 ? 'min-w-0 flex-1 font-bold text-text' : 'min-w-0 flex-1'}>
              {dayName(fmt, d.date)}
            </span>
          ))}
        </div>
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
