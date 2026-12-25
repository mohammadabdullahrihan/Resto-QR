import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import PageHeader from '../../../components/PageHeader.jsx';
import { dhakaDate } from '../../../lib/format.js';
import { useNow } from '../../../lib/useNow.js';
import { DataTable, EmptyState, Illustration, Input, Money, SectionHeader, Skeleton, Tabs, TabPanel } from '../../../components/ui/index.js';
import { useSalesReport, useTopItems } from './api.js';
import { dayLabel, presetRange, rangeProblem } from './helpers.js';
import { Kpi, KpiGrid, QueryError, SignedMoney } from './parts.jsx';

const PRESETS = ['today', 'days7', 'days30', 'custom'];
// Gross and net answer the page's question, so they lead; the rest of the sum sits beside them at a lower weight.
const LEAD = [
  ['gross', 'ops.reports.cards.gross', 'money'],
  ['net', 'ops.reports.cards.net', 'signed'],
];
const MORE = [
  ['orders', 'ops.reports.cards.orders', 'count'],
  ['vat', 'ops.reports.cards.vat', 'money'],
  ['serviceCharge', 'ops.reports.cards.serviceCharge', 'money'],
  ['refunds', 'ops.reports.cards.refunds', 'money'],
];

function Figure({ value, kind }) {
  if (kind === 'count') return <span className="tabular-nums">{value}</span>;
  return kind === 'signed' ? <SignedMoney paisa={value} /> : <Money paisa={value} />;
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
  const topColumns = [
    {
      key: 'name',
      header: t('ops.reports.top.name'),
      render: (r) => (
        <span className="flex items-center gap-3 py-1">
          <span className="w-6 text-right tabular-nums text-text-2">{topRows.indexOf(r) + 1}.</span>
          <span>{r.name}</span>
        </span>
      ),
    },
    { key: 'qty', header: t('ops.reports.top.qty'), align: 'right' },
    { key: 'revenue', header: t('ops.reports.top.revenue'), align: 'right', render: (r) => <Money paisa={r.revenue} /> },
  ];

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

        {ready && sales.isPending && <Skeleton className="h-48 w-full" />}

        {/* A range without sales keeps its frame: the figures are printed as zeros, with one sentence under them. */}
        {ready && data && (
          <>
            <KpiGrid className="grid-cols-2 sm:grid-cols-4">
              {LEAD.map(([key, label, kind]) => (
                <Kpi key={key} size="lead" label={t(label)} className="sm:col-span-2">
                  <Figure value={data[key]} kind={kind} />
                </Kpi>
              ))}
              {MORE.map(([key, label, kind]) => (
                <Kpi key={key} label={t(label)} hint={key === 'refunds' ? t('ops.reports.refundCount', { count: data.refundCount }) : undefined}>
                  <Figure value={data[key]} kind={kind} />
                </Kpi>
              ))}
            </KpiGrid>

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
            {!top.isError && (
              <DataTable
                caption={t('ops.reports.top.title')}
                columns={topColumns}
                rows={topRows}
                rowKey={(r) => r.menuItemId}
                loading={top.isPending}
                empty={<EmptyState illustration={<Illustration name="plate" className="w-32" />} title={t('ops.reports.top.empty')} />}
              />
            )}
          </>
        )}
      </TabPanel>
    </section>
  );
}
