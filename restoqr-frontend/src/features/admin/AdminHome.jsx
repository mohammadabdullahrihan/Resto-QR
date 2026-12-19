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
import { Banner, buttonClass, Card, cx, Money, Skeleton, StatusChip } from '../../components/ui/index.js';
import { useOpenSessions, usePendingRefundCount, usePlacedOrders, useSalesReport, useTodayOrders } from './ops/api.js';
import { dayLabel } from './ops/helpers.js';
import { QueryError, SignedMoney } from './ops/parts.jsx';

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

/** One headline number: skeleton while loading, a dash when its query failed, optionally a link. */
function Stat({ label, query, to, tone, children }) {
  const { t } = useTranslation();
  let value = children;
  if (query.isPending) value = <Skeleton className="h-8 w-24" />;
  else if (query.isError)
    value = (
      <>
        <span aria-hidden="true">{'\u2014'}</span>
        <span className="sr-only">{t('ops.dashboard.unavailable')}</span>
      </>
    );
  const body = (
    <>
      <p className="text-sm text-text-2">{label}</p>
      <div className="mt-1 flex items-center gap-2">
        <div className={cx('min-w-0 flex-1 text-2xl font-bold tabular-nums', tone === 'warning' && 'text-warning')}>
          {value}
        </div>
        {to && <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-text-3" />}
      </div>
    </>
  );
  return to ? (
    <Card as={Link} to={to} interactive>
      {body}
    </Card>
  ) : (
    <Card>{body}</Card>
  );
}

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
  const all = [sales, today, placed, sessions, refunds];
  const failed = all.filter((q) => q.isError);

  const pending = placed.data;
  const refundData = refunds.data;
  const links = [
    ['/admin/menu', 'menu'],
    ['/admin/tables', 'tables'],
    ['/admin/reports', 'reports'],
    ['/admin/audit', 'audit'],
    ...(role === 'owner'
      ? [
          ['/admin/staff', 'staff'],
          ['/admin/settings', 'settings'],
        ]
      : []),
  ];

  return (
    <section>
      <PageHeader title={t('ops.dashboard.title')} subtitle={t('ops.dashboard.subtitle', { date: dayLabel(day) })} />

      {failed.length > 0 && (
        <QueryError
          className="mb-4"
          error={failed[0].error}
          onRetry={() => failed.forEach((q) => q.refetch())}
        />
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label={t('ops.dashboard.pendingConfirm')} query={placed} to="/staff/waiter" tone={pending?.count ? 'warning' : undefined}>
          {pending && countText(pending.count, pending.more)}
        </Stat>
        <Stat label={t('ops.dashboard.pendingRefunds')} query={refunds} to="/admin/refunds" tone={refundData?.count ? 'warning' : undefined}>
          {refundData && countText(refundData.count, refundData.more)}
        </Stat>
        <Stat label={t('ops.dashboard.openTables')} query={sessions} to="/staff/cashier">
          {sessions.data}
        </Stat>
        <Stat label={t('ops.dashboard.orders')} query={today}>
          {today.data && countText(today.data.total, today.data.truncated)}
        </Stat>
        <Stat label={t('ops.dashboard.revenue')} query={sales}>
          {sales.data && <Money paisa={sales.data.gross} />}
        </Stat>
        <Stat label={t('ops.dashboard.net')} query={sales}>
          {sales.data && <SignedMoney paisa={sales.data.net} />}
        </Stat>
      </div>
      {sales.data && sales.data.refunds > 0 && (
        <p className="mt-2 text-sm text-text-2">
          {t('ops.dashboard.refundsToday', { count: sales.data.refundCount })} <Money paisa={sales.data.refunds} />
        </p>
      )}

      <h2 className="mb-2 mt-6 text-xl font-bold">{t('ops.dashboard.byStatus')}</h2>
      {today.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : today.isError ? (
        <Banner tone="warning">{t('ops.dashboard.statusUnavailable')}</Banner>
      ) : today.data.total === 0 ? (
        <p className="text-text-2">{t('ops.dashboard.noOrdersToday')}</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {ORDER_STATUSES.map((s) => (
            <li key={s} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface p-3">
              <StatusChip status={s} />
              <span className="text-xl font-bold tabular-nums">{today.data.counts[s] ?? 0}</span>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mb-2 mt-6 text-xl font-bold">{t('ops.dashboard.quickLinks')}</h2>
      <ul className="flex flex-wrap gap-2">
        {links.map(([to, key]) => (
          <li key={to}>
            <Link to={to} className={buttonClass({ variant: 'secondary', size: 'lg' })}>
              {t(`adminNav.${key}`)}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
