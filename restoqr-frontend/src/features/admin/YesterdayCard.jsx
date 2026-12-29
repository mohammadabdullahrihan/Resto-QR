import { useTranslation } from 'react-i18next';
import { TrendingUp } from 'lucide-react';
import { addDays } from '../../lib/format.js';
import { Money, Skeleton } from '../../components/ui/index.js';
import FadeIn from '../../components/staff/FadeIn.jsx';
import SoftCard from '../../components/staff/SoftCard.jsx';
import { dayLabel } from './ops/helpers.js';

/**
 * "Yesterday" under today's numbers: orders, sales and net of the previous Dhaka day, read from the seven-day report the
 * dashboard already fetches (no extra request). When yesterday had sales, a small pill says how far today has got
 * against it ("so far 62% of yesterday"): a pace, not a verdict, because the day is not over. Nothing is shown if the
 * report failed (the dashboard already shows that error once).
 */
export default function YesterdayCard({ days, today, todayGross, loading }) {
  const { t } = useTranslation();
  if (loading) return <Skeleton className="h-24 w-full" />;
  if (!days) return null;

  const date = addDays(today, -1);
  const y = days.find((d) => d.date === date);
  if (!y) return null;

  const pace = y.gross > 0 && todayGross != null ? Math.round((todayGross * 100) / y.gross) : null;
  return (
    <FadeIn delay={0.1}>
      <SoftCard innerClassName="p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div>
            <h3 className="type-label text-text">{t('ops.dashboard.yesterday.title')}</h3>
            <p className="type-meta">{dayLabel(date)}</p>
          </div>
          {pace !== null && (
            <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-brand-soft px-3 text-sm font-medium text-brand-soft-fg motion-safe:animate-pop-in">
              <TrendingUp aria-hidden="true" className="size-4" />
              {t('ops.dashboard.yesterday.pace', { pct: pace })}
            </span>
          )}
        </div>
        {y.orders === 0 ? (
          <p className="mt-3 text-text-2">{t('ops.dashboard.yesterday.none')}</p>
        ) : (
          <dl className="mt-3 grid grid-cols-3 divide-x divide-border-soft">
            <div className="pr-3">
              <dt className="text-sm text-text-2">{t('ops.dashboard.yesterday.orders')}</dt>
              <dd className="type-label tabular-nums text-text">{y.orders}</dd>
            </div>
            <div className="px-3">
              <dt className="text-sm text-text-2">{t('ops.dashboard.yesterday.gross')}</dt>
              <dd className="type-label tabular-nums text-text">
                <Money paisa={y.gross} />
              </dd>
            </div>
            <div className="pl-3">
              <dt className="text-sm text-text-2">{t('ops.dashboard.yesterday.net')}</dt>
              <dd className="type-label tabular-nums text-text">
                <Money paisa={y.net} />
              </dd>
            </div>
          </dl>
        )}
      </SoftCard>
    </FadeIn>
  );
}
