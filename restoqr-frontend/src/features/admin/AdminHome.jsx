import { useCallback, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { BarChart3, BellRing, Banknote, ChevronRight, LayoutDashboard, QrCode, ReceiptText, ScrollText, Settings, ShoppingBag, Table2, TrendingUp, Undo2, UtensilsCrossed, Users } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore.js';
import { useSocketEvent } from '../../lib/staffSocket.js';
import { EVENTS } from '../../lib/events.js';
import { ORDER_STATUSES } from '../../lib/enums.js';
import { dhakaDate } from '../../lib/format.js';
import { useNow } from '../../lib/useNow.js';
import PageHeader from '../../components/PageHeader.jsx';
import { Banner, Card, IconTile, Money, SectionHeader, Skeleton, StatCard, StatusChip } from '../../components/ui/index.js';
import { useOpenSessions, usePendingRefundCount, usePlacedOrders, useSalesReport, useTodayOrders } from './ops/api.js';
import { dayLabel, presetRange } from './ops/helpers.js';
import { QueryError, SignedMoney } from './ops/parts.jsx';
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

/** One headline number: skeleton while loading, a dash when its query failed, optionally a link to the page that acts on it. */
function Stat({ label, query, to, icon, tone, emphasis, children }) {
  const { t } = useTranslation();
  const failed = query.isError;
  return (
    <StatCard
      label={label}
      icon={icon}
      tone={tone}
      loading={query.isPending}
      emphasis={emphasis}
      {...(to ? { as: Link, to } : null)}
      value={
        failed ? (
          <>
            <span aria-hidden="true">{'\u2014'}</span>
            <span className="sr-only">{t('ops.dashboard.unavailable')}</span>
          </>
        ) : (
          children
        )
      }
    />
  );
}

// Quick actions: the three everyday screens first, then the log and (owner only) staff and settings.
const QUICK = [
  ['/admin/menu', 'menu', UtensilsCrossed, 'brand'],
  ['/admin/tables', 'tables', QrCode, 'info'],
  ['/admin/reports', 'reports', BarChart3, 'success'],
  ['/admin/audit', 'audit', ScrollText, 'violet'],
  ['/admin/staff', 'staff', Users, 'teal', true],
  ['/admin/settings', 'settings', Settings, 'neutral', true],
];

function QuickAction({ to, name, icon, tone }) {
  const { t } = useTranslation();
  return (
    <Card as={Link} to={to} interactive className="flex items-center gap-3">
      <IconTile icon={icon} tone={tone} />
      <span className="min-w-0 flex-1">
        <span className="block type-label text-text">{t(`adminNav.${name}`)}</span>
        <span className="block text-caption text-text-2">{t(`ops.dashboard.quick.${name}`)}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-text-3" />
    </Card>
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
  // The last seven Dhaka days (today included) from the same reports endpoint the Reports screen uses.
  const week = useSalesReport(presetRange('days7', day));
  const all = [sales, today, placed, sessions, refunds, week];
  const failed = all.filter((q) => q.isError);

  const pending = placed.data;
  const refundData = refunds.data;
  const quick = QUICK.filter(([, , , , ownerOnly]) => !ownerOnly || role === 'owner');

  return (
    <section className="space-y-8">
      <PageHeader icon={LayoutDashboard} title={t('ops.dashboard.title')} subtitle={t('ops.dashboard.subtitle', { date: dayLabel(day) })} />

      {failed.length > 0 && <QueryError error={failed[0].error} onRetry={() => failed.forEach((q) => q.refetch())} />}

      <div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Stat label={t('ops.dashboard.pendingConfirm')} query={placed} to="/staff/waiter" icon={BellRing} tone="warning" emphasis={pending?.count ? 'warning' : undefined}>
            {pending && countText(pending.count, pending.more)}
          </Stat>
          <Stat label={t('ops.dashboard.pendingRefunds')} query={refunds} to="/admin/refunds" icon={Undo2} tone="danger" emphasis={refundData?.count ? 'warning' : undefined}>
            {refundData && countText(refundData.count, refundData.more)}
          </Stat>
          <Stat label={t('ops.dashboard.openTables')} query={sessions} to="/staff/cashier" icon={Table2} tone="info">
            {sessions.data}
          </Stat>
          <Stat label={t('ops.dashboard.orders')} query={today} icon={ShoppingBag} tone="violet">
            {today.data && countText(today.data.total, today.data.truncated)}
          </Stat>
          <Stat label={t('ops.dashboard.revenue')} query={sales} icon={Banknote} tone="success">
            {sales.data && <Money paisa={sales.data.gross} />}
          </Stat>
          <Stat label={t('ops.dashboard.net')} query={sales} icon={TrendingUp} tone="teal">
            {sales.data && <SignedMoney paisa={sales.data.net} />}
          </Stat>
        </div>
        {sales.data && sales.data.refunds > 0 && (
          <p className="mt-3 text-sm text-text-2">
            {t('ops.dashboard.refundsToday', { count: sales.data.refundCount })} <Money paisa={sales.data.refunds} />
          </p>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <SectionHeader title={t('ops.dashboard.chart.title')} subtitle={t('ops.dashboard.chart.subtitle')} />
          <Card variant="raised" padding="lg">
            <SalesChart days={week.data?.byDay ?? []} loading={week.isPending} unavailable={week.isError} />
          </Card>
        </div>

        <div>
          <SectionHeader title={t('ops.dashboard.byStatus')} />
          {today.isPending ? (
            <Skeleton className="h-48 w-full" />
          ) : today.isError ? (
            <Banner tone="warning">{t('ops.dashboard.statusUnavailable')}</Banner>
          ) : today.data.total === 0 ? (
            <Card className="flex items-center gap-3">
              <IconTile icon={ReceiptText} tone="neutral" />
              <p className="text-text-2">{t('ops.dashboard.noOrdersToday')}</p>
            </Card>
          ) : (
            <Card padding="none">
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
        <SectionHeader title={t('ops.dashboard.quickLinks')} />
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quick.map(([to, name, icon, tone]) => (
            <li key={to}>
              <QuickAction to={to} name={name} icon={icon} tone={tone} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
