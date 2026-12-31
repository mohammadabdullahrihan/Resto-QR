import { lazy, Suspense, useCallback, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import Area from '../../components/Area.jsx';
import { useAuthStore } from '../../stores/authStore.js';
import { useLivePollMs } from '../../lib/livePoll.js';
import { useSocketEvent } from '../../lib/staffSocket.js';
import { EVENTS } from '../../lib/events.js';
import { ORDER_STATUSES } from '../../lib/enums.js';
import { dhakaDate, formatTime } from '../../lib/format.js';
import { useNow } from '../../lib/useNow.js';
import { Stagger, StaggerItem } from '../../components/motion/index.js';
import PageHeader from '../../components/PageHeader.jsx';
import { Banner, Icon3D, Money, Skeleton, StatusChip } from '../../components/ui/index.js';
import FadeIn from '../../components/staff/FadeIn.jsx';
import SoftCard from '../../components/staff/SoftCard.jsx';
import { PhotoCardsSkeleton } from '../../components/staff/Skeletons.jsx';
import DishPhoto, { useDishPhotos } from '../../components/staff/DishPhoto.jsx';
import { useOpenSessions, usePendingRefundCount, usePlacedOrders, useSalesReport, useTodayOrders, useTopItems } from './ops/api.js';
import { dayLabel, presetRange } from './ops/helpers.js';
import { Count, Kpi, KpiGrid, MoneyCount, QueryError, SignedCount } from './ops/parts.jsx';
import SalesChart from './SalesChart.jsx';
import YesterdayCard from './YesterdayCard.jsx';

// The owner's first-run guide (docs/02 A12): its own chunk and strings, fetched only for an owner.
const FirstRunCard = lazy(() => import('./guide/FirstRunCard.jsx'));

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
  // No socket (06 D104): refresh the dashboard every 20 s while the tab is in front.
  const pollMs = useLivePollMs();
  useEffect(() => {
    if (!pollMs) return undefined;
    const id = setInterval(() => document.visibilityState === 'visible' && refresh(), pollMs * 2);
    return () => clearInterval(id);
  }, [pollMs, refresh]);
  useSocketEvent(EVENTS.ORDER_NEW, refresh);
  useSocketEvent(EVENTS.ORDER_CONFIRMED, refresh);
  useSocketEvent(EVENTS.ORDER_REJECTED, refresh);
  useSocketEvent(EVENTS.ORDER_STATUS, refresh);
}

// Quick links: the three everyday screens first, then the log and (owner only) staff and settings. Each carries its 3D icon (the same one as the sidebar).
const QUICK = [
  ['/admin/menu', 'menu', false, 'menu'],
  ['/admin/tables', 'tables', false, 'qr'],
  ['/admin/reports', 'reports', false, 'report'],
  ['/admin/audit', 'audit', false, 'audit'],
  ['/admin/staff', 'staff', true, 'staff'],
  ['/admin/settings', 'settings', true, 'settings'],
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
  const popular = useTopItems(presetRange('days7', day));
  const photos = useDishPhotos();
  const popularItems = (popular.data ?? []).slice(0, 6);
  const all = [sales, today, placed, sessions, refunds, week];
  const failed = all.filter((q) => q.isError);

  const pending = placed.data;
  const refundData = refunds.data;
  const quick = QUICK.filter(([, , ownerOnly]) => !ownerOnly || role === 'owner');
  const state = (q) => ({ loading: q.isPending, failed: q.isError });

  return (
    <section className="space-y-8">
      <PageHeader title={t('ops.dashboard.title')} subtitle={t('ops.dashboard.subtitle', { date: dayLabel(day) })} />

      {role === 'owner' && (
        <Suspense fallback={null}>
          <Area name="guide">
            <FirstRunCard />
          </Area>
        </Suspense>
      )}

      {failed.length > 0 && <QueryError error={failed[0].error} onRetry={() => failed.forEach((q) => q.refetch())} />}

      {/* The screen's one question: what needs me now. Each figure is a link to the place that acts on it. */}
      <div className="space-y-4">
        <h2 className="type-subheading text-text">{t('ops.dashboard.attention')}</h2>
        <KpiGrid className="sm:grid-cols-3">
          <Kpi size="lead" inline art="bell" label={t('ops.dashboard.pendingConfirm')} to="/staff/waiter" emphasis={Boolean(pending?.count)} {...state(placed)}>
            {pending && <Count value={pending.count} more={pending.more} />}
          </Kpi>
          <Kpi size="lead" inline art="refund" label={t('ops.dashboard.pendingRefunds')} to="/admin/refunds" emphasis={Boolean(refundData?.count)} {...state(refunds)}>
            {refundData && <Count value={refundData.count} more={refundData.more} />}
          </Kpi>
          <Kpi size="lead" inline art="table" label={t('ops.dashboard.openTables')} to="/staff/cashier" {...state(sessions)}>
            {sessions.data !== undefined && <Count value={sessions.data} />}
          </Kpi>
        </KpiGrid>

        {/* Today's numbers: calmer, one container split by rules. Zeros are printed as zeros. */}
        <KpiGrid className="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi inline art="orders" label={t('ops.dashboard.orders')} {...state(today)}>
            {today.data && <Count value={today.data.total} more={today.data.truncated} />}
          </Kpi>
          <Kpi inline art="cashier" label={t('ops.dashboard.revenue')} {...state(sales)}>
            {sales.data && <MoneyCount paisa={sales.data.gross} />}
          </Kpi>
          <Kpi inline art="report" label={t('ops.dashboard.net')} {...state(sales)}>
            {sales.data && <SignedCount paisa={sales.data.net} />}
          </Kpi>
          <Kpi inline art="receipt" label={t('ops.dashboard.avgBill')} {...state(sales)}>
            {sales.data && (sales.data.orders > 0 ? <MoneyCount paisa={Math.round(sales.data.gross / sales.data.orders)} /> : <span className="text-text-3">—</span>)}
          </Kpi>
        </KpiGrid>
        {sales.dataUpdatedAt > 0 && (
          <p className="text-sm text-text-3">{t('ops.dashboard.updatedAt', { time: formatTime(new Date(sales.dataUpdatedAt).toISOString()) })}</p>
        )}
        {sales.data && sales.data.refunds > 0 && (
          <p className="text-sm text-text-2">
            {t('ops.dashboard.refundsToday', { count: sales.data.refundCount })} <Money paisa={sales.data.refunds} />
          </p>
        )}
        <YesterdayCard days={week.data?.byDay} today={day} todayGross={sales.data?.gross} loading={week.isPending} />
      </div>

      <div className="grid gap-8 lg:grid-cols-3 lg:gap-6">
        <div className="lg:col-span-2">
          <h2 className="type-subheading text-text">{t('ops.dashboard.chart.title')}</h2>
          <p className="mb-3 type-meta">{t('ops.dashboard.chart.subtitle')}</p>
          <FadeIn delay={0.2}>
            <SoftCard elevate="lg" innerClassName="p-4 md:p-6">
              <SalesChart days={week.data?.byDay ?? []} loading={week.isPending} unavailable={week.isError} />
            </SoftCard>
          </FadeIn>
        </div>

        <div>
          <h2 className={H2}>{t('ops.dashboard.byStatus')}</h2>
          {today.isPending ? (
            <Skeleton className="h-48 w-full" />
          ) : today.isError ? (
            <Banner tone="warning">{t('ops.dashboard.statusUnavailable')}</Banner>
          ) : (
            <FadeIn delay={0.28}>
              <SoftCard innerClassName="p-0">
                {today.data.total === 0 && <p className="border-b border-border-soft px-4 py-3 text-sm text-text-2">{t('ops.dashboard.noOrdersToday')}</p>}
                <ul className="divide-y divide-border-soft">
                  {ORDER_STATUSES.map((s) => (
                    <li key={s} className="flex min-h-12 items-center justify-between gap-2 px-4 py-2">
                      <StatusChip status={s} />
                      <span className="type-label tabular-nums">{today.data.counts[s] ?? 0}</span>
                    </li>
                  ))}
                </ul>
              </SoftCard>
            </FadeIn>
          )}
        </div>
      </div>

      {popular.isPending && (
        <div>
          <h2 className="type-subheading text-text">{t('ops.dashboard.popular.title')}</h2>
          <p className="mb-3 type-meta">{t('ops.dashboard.popular.subtitle')}</p>
          <PhotoCardsSkeleton />
        </div>
      )}

      {popularItems.length > 0 && (
        <div>
          <h2 className="type-subheading text-text">{t('ops.dashboard.popular.title')}</h2>
          <p className="mb-3 type-meta">{t('ops.dashboard.popular.subtitle')}</p>
          <Stagger as="ul" inView={false} delay={0.25} className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            {popularItems.map((item, i) => (
              <StaggerItem as="li" key={item.menuItemId}>
                <SoftCard bare lift className="h-full">
                  <div className="h-full overflow-hidden rounded-2xl bg-surface">
                    <DishPhoto id={item.menuItemId} photos={photos} size="fill" className="rounded-none ring-0" />
                    <div className="p-3">
                      <p className="line-clamp-2 type-label text-text">
                        <span className="tabular-nums text-text-2">{i + 1}. </span>
                        {item.name}
                      </p>
                      <p className="mt-1 type-meta tabular-nums">{t('ops.dashboard.popular.sold', { count: item.qty })}</p>
                    </div>
                  </div>
                </SoftCard>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      )}

      <div>
        <h2 className={H2}>{t('ops.dashboard.quickLinks')}</h2>
        <Stagger as="ul" inView={false} delay={0.3} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quick.map(([to, name, , art]) => (
            <StaggerItem as="li" key={to}>
              <SoftCard bare lift className="h-full">
                <Link to={to} className="flex min-h-16 items-center gap-3 rounded-2xl bg-surface px-4 py-3 transition-ui hover:bg-surface-2">
                  <Icon3D name={art} size="lg" />
                  <span className="min-w-0 flex-1">
                    <span className="block type-label text-text">{t(`adminNav.${name}`)}</span>
                    <span className="block text-sm text-text-2">{t(`ops.dashboard.quick.${name}`)}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-3" />
                </Link>
              </SoftCard>
            </StaggerItem>
          ))}
        </Stagger>
      </div>
    </section>
  );
}
