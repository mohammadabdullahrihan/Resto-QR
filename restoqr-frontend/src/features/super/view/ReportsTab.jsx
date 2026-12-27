import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { Badge, Money, SectionHeader } from '../../../components/ui/index.js';
import SalesChart from '../../admin/SalesChart.jsx';
import { presetRange } from '../../admin/ops/helpers.js';
import { Count, Kpi, KpiGrid, MoneyCount, SignedCount } from '../../admin/ops/parts.jsx';
import { useView } from './api.js';
import { Filters, Nothing, Pane } from './shared.jsx';

const PRESETS = ['today', 'days7', 'days30'];
const RANK_TONE = ['brand', 'violet', 'teal'];

/** Sales for a day, a week or a month: the four figures, the days as bars and the best sellers. Same numbers the owner's report shows. */
export default function ReportsTab({ id }) {
  const { t } = useTranslation();
  const [preset, setPreset] = useState('days30');
  const range = presetRange(preset);
  const sales = useView(id, 'reports/sales', range);
  const top = useView(id, 'reports/top-items', { ...range, limit: 8 });
  return (
    <div className="space-y-6">
      <Filters label={t('ops.reports.range.label')} value={preset} onChange={setPreset} options={PRESETS.map((p) => [p, t(`ops.reports.range.${p}`)])} />
      <Pane query={sales} rows={4} shape="kpi">
        {(r) => (
          <>
            <KpiGrid className="grid-cols-2 lg:grid-cols-4">
              <Kpi art="report" label={t('ops.reports.cards.gross')}>
                <MoneyCount paisa={r.gross} />
              </Kpi>
              <Kpi art="orders" label={t('ops.reports.cards.orders')}>
                <Count value={r.orders} />
              </Kpi>
              <Kpi art="refund" label={t('ops.reports.cards.refunds')} hint={t('ops.reports.refundCount', { count: r.refundCount })}>
                <MoneyCount paisa={r.refunds} />
              </Kpi>
              <Kpi art="receipt" label={t('ops.reports.cards.net')}>
                <SignedCount paisa={r.net} />
              </Kpi>
            </KpiGrid>
            <SoftCard className="mt-4" innerClassName="p-4 md:p-5">
              <SalesChart days={r.byDay} />
            </SoftCard>
          </>
        )}
      </Pane>
      <div>
        <SectionHeader title={t('ops.reports.top.title')} />
        <Pane query={top} rows={2}>
          {({ items }) =>
            items.length === 0 ? (
              <Nothing art="report" title={t('ops.reports.top.empty')} />
            ) : (
              <ol className="grid gap-3 md:grid-cols-2">
                {items.map((it, i) => (
                  <li key={it.menuItemId}>
                    <SoftCard innerClassName="flex items-center gap-3 p-3">
                      <Badge tone={RANK_TONE[i] ?? 'neutral'} className="size-8 justify-center text-base">
                        {i + 1}
                      </Badge>
                      <span className="min-w-0 flex-1 break-words font-medium text-text">{it.name}</span>
                      <span className="text-sm text-text-2">
                        <span className="tabular-nums">{it.qty}</span> · <Money paisa={it.revenue} />
                      </span>
                    </SoftCard>
                  </li>
                ))}
              </ol>
            )
          }
        </Pane>
      </div>
    </div>
  );
}
