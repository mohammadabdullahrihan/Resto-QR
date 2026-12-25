import { useCallback, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore.js';
import { useSocketEvent } from '../../lib/staffSocket.js';
import { EVENTS } from '../../lib/events.js';
import { ORDER_STATUSES } from '../../lib/enums.js';
import { dhakaDate } from '../../lib/format.js';
import { useNow } from '../../lib/useNow.js';
import PageHeader from '../../components/PageHeader.jsx';
import { Banner, Card, Money, Skeleton, StatusChip } from '../../components/ui/index.js';
import { useOpenSessions, usePendingRefundCount, usePlacedOrders, useSalesReport, useTodayOrders } from './ops/api.js';
import { dayLabel, presetRange } from './ops/helpers.js';
import { Kpi, KpiGrid, QueryError, SignedMoney } from './ops/parts.jsx';
import SalesChart from './SalesChart.jsx';

// Events that change today's numbers. The staff layout already refetches orders/sessions on these; the
// dashboard also refreshes the report and the refund badge (a payment arrives as an order:status).
const REFRESH_MS = 300;

function useLiveRefresh() {
  const qc = useQueryClient();
  const timer = useRef(null);
  // One refetch for a burst of events.
  const refresh = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      for (const key of ['reports', 'orders', 'sessions', 'refunds']) qc.invalidateQueries({ queryKey: [key] });
    }, REFRESH_MS);
  }, [qc]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useSocketEvent(EVENTS.ORDER_NEW, refresh);
  useSocketEvent(EVENTS.ORDER_CONFIRMED, refresh);
  useSocketEvent(EVENTS.ORDER_REJECTED, refresh);
  useSocketEvent(EVENTS.ORDER_STATUS, refresh);
}

const countText = (count, more) => (more ? `${count}+` : String(count));

// Quick links: the three everyday screens first, then the log and (owner only) staff and settings. A plain divided list: no icons.
const QUICK = [
  ['/admin/menu', 'menu'],
  ['/admin/tables', 'tables'],
  ['/admin/reports', 'reports'],
  ['/admin/audit', 'audit'],
  ['/admin/staff', 'staff', true],
  ['/admin/settings', 'settings', true],
];

const H2 = 'mb-3 type-subheading text-text';

export default function AdminHome() {
  const { t } = useTranslation();
  const role = useAuthStore((s) => s.user?.role);
  const now = useNow(60_000);
  const day = dhakaDate(now);
  useLiveRefresh();

  const sales = useSalesReport({ from: day, to: day });
  const today = useTodayOrders(day);
  const placed = usePlacedOrders();
  const sessions = useOpenSessions();
  const refunds = usePendingRefundCount();
  // The last seven Dhaka days (today included) from the same reports endpoint the Reports screen uses.
  const week = useSalesReport(presetRange('days7', day));
  const all = [sales, today, placed, sessions, refunds, week];
  const failed = all.filter((q) => q.isError);

  const pending = placed.data;
  const refundData = refunds.data;
  const quick = QUICK.filter(([, , ownerOnly]) => !ownerOnly || role === 'owner');
  const state = (q) => ({ loading: q.isPending, failed: q.isError });

  return (
    <section className="space-y-8">
      <PageHeader title={t('ops.dashboard.title')} subtitle={t('ops.dashboard.subtitle', { date: dayLabel(day) })} />

      {failed.length > 0 && <QueryError error={failed[0].error} onRetry={() => failed.forEach((q) => q.refetch())} />}

      {/* The screen's one question: what needs me now. Each figure is a link to the place that acts on it. */}
      <div className="space-y-4">
        <h2 className="type-subheading text-text">{t('ops.dashboard.attention')}</h2>
        <KpiGrid className="sm:grid-cols-3">
          <Kpi size="lead" inline label={t('ops.dashboard.pendingConfirm')} to="/staff/waiter" emphasis={Boolean(pending?.count)} {...state(placed)}>
            {pending && countText(pending.count, pending.more)}
          </Kpi>
          <Kpi size="lead" inline label={t('ops.dashboard.pendingRefunds')} to="/admin/refunds" emphasis={Boolean(refundData?.count)} {...state(refunds)}>
            {refundData && countText(refundData.count, refundData.more)}
          </Kpi>
          <Kpi size="lead" inline label={t('ops.dashboard.openTables')} to="/staff/cashier" {...state(sessions)}>
            {sessions.data}
          </Kpi>
        </KpiGrid>

        {/* Today's numbers: calmer, one container split by rules. Zeros are printed as zeros. */}
        <KpiGrid className="grid-cols-3">
          <Kpi label={t('ops.dashboard.orders')} {...state(today)}>
            {today.data && countText(today.data.total, today.data.truncated)}
          </Kpi>
          <Kpi label={t('ops.dashboard.revenue')} {...state(sales)}>
            {sales.data && <Money paisa={sales.data.gross} />}
          </Kpi>
          <Kpi label={t('ops.dashboard.net')} {...state(sales)}>
            {sales.data && <SignedMoney paisa={sales.data.net} />}
          </Kpi>
        </KpiGrid>
        {sales.data && sales.data.refunds > 0 && (
          <p className="text-sm text-text-2">
            {t('ops.dashboard.refundsToday', { count: sales.data.refundCount })} <Money paisa={sales.data.refunds} />
          </p>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-3 lg:gap-6">
        <div className="lg:col-span-2">
          <h2 className="type-subheading text-text">{t('ops.dashboard.chart.title')}</h2>
          <p className="mb-3 type-meta">{t('ops.dashboard.chart.subtitle')}</p>
          <Card variant="flat" padding="lg">
            <SalesChart days={week.data?.byDay ?? []} loading={week.isPending} unavailable={week.isError} />
          </Card>
        </div>

        <div>
          <h2 className={H2}>{t('ops.dashboard.byStatus')}</h2>
          {today.isPending ? (
            <Skeleton className="h-48 w-full" />
          ) : today.isError ? (
            <Banner tone="warning">{t('ops.dashboard.statusUnavailable')}</Banner>
          ) : (
            <Card variant="flat" padding="none">
              {today.data.total === 0 && <p className="border-b border-border-soft px-4 py-3 text-sm text-text-2">{t('ops.dashboard.noOrdersToday')}</p>}
              <ul className="divide-y divide-border-soft">
                {ORDER_STATUSES.map((s) => (
                  <li key={s} className="flex items-center justify-between gap-2 px-4 py-2">
                    <StatusChip status={s} />
                    <span className="type-label tabular-nums">{today.data.counts[s] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>

      <div>
        <h2 className={H2}>{t('ops.dashboard.quickLinks')}</h2>
        <ul className="surface-flat divide-y divide-border-soft overflow-hidden">
          {quick.map(([to, name]) => (
            <li key={to}>
              <Link to={to} className="flex min-h-12 items-center gap-3 px-4 py-2 transition-ui hover:bg-surface-2">
                <span className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
                  <span className="block type-label text-text sm:w-1/3">{t(`adminNav.${name}`)}</span>
                  <span className="block text-sm text-text-2">{t(`ops.dashboard.quick.${name}`)}</span>
                </span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-3" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
