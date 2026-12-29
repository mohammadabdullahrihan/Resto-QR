import { useState } from 'react';
import { ConciergeBell, Percent, Receipt, TrendingUp, Undo2, Wallet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import PageHeader from '../../../components/PageHeader.jsx';
import { dhakaDate } from '../../../lib/format.js';
import { useNow } from '../../../lib/useNow.js';
import { Badge, DataTable, EmptyState, Illustration, Input, Money, SectionHeader, Tabs, TabPanel } from '../../../components/ui/index.js';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { KpiSkeleton, RowsSkeleton } from '../../../components/staff/Skeletons.jsx';
import { Stagger, StaggerItem } from '../../../components/motion/index.js';
import DishPhoto, { useDishPhotos } from '../../../components/staff/DishPhoto.jsx';
import { useSalesReport, useTopItems } from './api.js';
import { dayLabel, presetRange, rangeProblem } from './helpers.js';
import { Count, Kpi, KpiGrid, MoneyCount, QueryError, SignedCount, SignedMoney } from './parts.jsx';

const PRESETS = ['today', 'days7', 'days30', 'custom'];
// Gross and net answer the page's question, so they lead; the rest of the sum sits beside them at a lower weight.
const LEAD = [
  ['gross', 'ops.reports.cards.gross', 'money', TrendingUp, 'brand'],
  ['net', 'ops.reports.cards.net', 'signed', Wallet, 'success'],
];
const MORE = [
  ['orders', 'ops.reports.cards.orders', 'count', Receipt, 'info'],
  ['vat', 'ops.reports.cards.vat', 'money', Percent, 'warning'],
  ['serviceCharge', 'ops.reports.cards.serviceCharge', 'money', ConciergeBell, 'violet'],
  ['refunds', 'ops.reports.cards.refunds', 'money', Undo2, 'danger'],
];
const RANK_TONE = ['brand', 'violet', 'teal']; // the podium; the rest are neutral

function Figure({ value, kind }) {
  if (kind === 'count') return <Count value={value} />;
  return kind === 'signed' ? <SignedCount paisa={value} /> : <MoneyCount paisa={value} />;
}

export default function ReportsPage() {
  const { t } = useTranslation();
  const now = useNow(60_000);
  const today = dhakaDate(now);
  const [preset, setPreset] = useState('today');
  const [custom, setCustom] = useState({ from: '', to: '' });

  // The report always asks the server for the range; every figure below is the server's number.
  const range = preset === 'custom' ? custom : presetRange(preset, today);
  const problem = preset === 'custom' ? rangeProblem(custom) : null;
  const ready = !problem;
  const sales = useSalesReport(range, ready);
  const top = useTopItems(range, ready);
  const data = sales.data;
  const empty = data && data.orders === 0 && data.refundCount === 0;

  const tabs = PRESETS.map((id) => ({ id, label: t(`ops.reports.range.${id}`) }));
  const dayColumns = [
    { key: 'date', header: t('ops.reports.byDay.date'), render: (r) => dayLabel(r.date) },
    { key: 'orders', header: t('ops.reports.byDay.orders'), align: 'right' },
    { key: 'gross', header: t('ops.reports.byDay.gross'), align: 'right', render: (r) => <Money paisa={r.gross} /> },
    { key: 'refunds', header: t('ops.reports.byDay.refunds'), align: 'right', render: (r) => <Money paisa={r.refunds} /> },
    { key: 'net', header: t('ops.reports.byDay.net'), align: 'right', render: (r) => <SignedMoney paisa={r.net} /> },
  ];
  const topRows = top.data ?? [];
  const photos = useDishPhotos();
  return (
    <section>
      <PageHeader title={t('ops.reports.title')} subtitle={ready ? t('ops.reports.period', { from: dayLabel(range.from), to: dayLabel(range.to) }) : undefined} />

      <Tabs tabs={tabs} value={preset} onChange={setPreset} label={t('ops.reports.range.label')} />
      <TabPanel id={preset} className="mt-4">
        {preset === 'custom' && (
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <Input type="date" label={t('ops.reports.from')} value={custom.from} max={today} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
            <Input
              type="date"
              label={t('ops.reports.to')}
              value={custom.to}
              max={today}
              onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))}
              error={problem === 'order' || problem === 'long' ? t(`ops.reports.problem.${problem}`) : undefined}
            />
          </div>
        )}

        {problem === 'incomplete' && <EmptyState illustration={<Illustration name="chart" />} title={t('ops.reports.pickRange')} />}

        {ready && sales.isError && <QueryError className="mb-4" error={sales.error} onRetry={() => sales.refetch()} />}

        {ready && sales.isPending && <KpiSkeleton count={6} className="sm:grid-cols-4" />}

        {/* A range without sales keeps its frame: the figures are printed as zeros, with one sentence under them. */}
        {ready && data && (
          <>
            <KpiGrid className="grid-cols-2 sm:grid-cols-4">
              {LEAD.map(([key, label, kind, icon, tone]) => (
                <Kpi key={key} size="lead" label={t(label)} icon={icon} tone={tone} className="sm:col-span-2">
                  <Figure value={data[key]} kind={kind} />
                </Kpi>
              ))}
              {MORE.map(([key, label, kind, icon, tone]) => (
                <Kpi key={key} label={t(label)} icon={icon} tone={tone} hint={key === 'refunds' ? t('ops.reports.refundCount', { count: data.refundCount }) : undefined}>
                  <Figure value={data[key]} kind={kind} />
                </Kpi>
              ))}
            </KpiGrid>

            {data.tips > 0 && (
              <p className="mt-3 text-sm text-text-2">
                {t('ops.reports.tips', { count: data.tipCount })} <Money paisa={data.tips} /> {t('ops.reports.tipsNote')}
              </p>
            )}

            {empty && <p className="surface-flat mt-4 border-dashed p-6 text-center text-text-2">{t('ops.reports.empty')}</p>}

            {!empty && data.byDay.length > 1 && (
              <>
                <SectionHeader className="mt-8" title={t('ops.reports.byDay.title')} />
                <DataTable caption={t('ops.reports.byDay.title')} columns={dayColumns} rows={data.byDay} rowKey={(r) => r.date} />
              </>
            )}
          </>
        )}

        {ready && !empty && (
          <>
            <SectionHeader className="mt-8" title={t('ops.reports.top.title')} />
            {top.isError && <QueryError error={top.error} onRetry={() => top.refetch()} />}
            {!top.isError &&
              (top.isPending ? (
                <RowsSkeleton rows={3} className="grid gap-3 md:grid-cols-2" />
              ) : topRows.length === 0 ? (
                <EmptyState illustration={<Illustration name="plate" className="w-32" />} title={t('ops.reports.top.empty')} />
              ) : (
                <Stagger as="ol" inView={false} gap={0.05} aria-label={t('ops.reports.top.title')} className="grid gap-3 md:grid-cols-2">
                  {topRows.map((r, i) => (
                    <StaggerItem as="li" key={r.menuItemId}>
                      <SoftCard bare className="h-full">
                        <div className="flex h-full items-center gap-3 rounded-2xl bg-surface p-3">
                          <Badge tone={RANK_TONE[i] ?? 'neutral'} className="min-w-8 justify-center tabular-nums">
                            {i + 1}
                          </Badge>
                          <DishPhoto id={r.menuItemId} photos={photos} size="lg" />
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 break-words type-subheading text-text">{r.name}</p>
                            <p className="type-meta tabular-nums">{t('ops.dashboard.popular.sold', { count: r.qty })}</p>
                          </div>
                          <span className="type-heading tabular-nums">
                            <Money paisa={r.revenue} />
                          </span>
                        </div>
                      </SoftCard>
                    </StaggerItem>
                  ))}
                </Stagger>
              ))}
          </>
        )}
      </TabPanel>
    </section>
  );
}
