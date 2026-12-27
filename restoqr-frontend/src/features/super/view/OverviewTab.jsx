import { useTranslation } from 'react-i18next';
import { CalendarDays, MapPin, Percent, Phone, ReceiptText } from 'lucide-react';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { SectionHeader } from '../../../components/ui/index.js';
import { formatDateTime } from '../../../lib/format.js';
import { Count, Kpi, KpiGrid, MoneyCount } from '../../admin/ops/parts.jsx';
import { useView } from './api.js';
import { Pane } from './shared.jsx';

function Row({ icon: Icon, label, children }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
      <dt className="flex w-40 shrink-0 items-center gap-2 text-sm font-medium text-text-2">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {label}
      </dt>
      <dd className="min-w-0 flex-1 break-words text-text">{children}</dd>
    </div>
  );
}

/** Today's numbers, the counts (each links to its tab) and the restaurant's own details. */
export default function OverviewTab({ id, restaurant: r }) {
  const { t } = useTranslation();
  const query = useView(id, 'overview');
  const none = t('super.detail.none');
  return (
    <div className="space-y-6">
      <div>
        <SectionHeader title={t('super.view.today')} />
        <Pane query={query} rows={4} shape="kpi">
          {({ today, counts }) => (
            <KpiGrid className="grid-cols-2 lg:grid-cols-4">
              <Kpi art="report" label={t('super.view.gross')}>
                <MoneyCount paisa={today.gross} />
              </Kpi>
              <Kpi art="orders" label={t('super.view.paidOrders')}>
                <Count value={today.orders} />
              </Kpi>
              <Kpi art="table" label={t('super.view.openTables')}>
                <Count value={counts.openTables} />
              </Kpi>
              <Kpi art="refund" label={t('super.view.pendingRefunds')} to={`/super/restaurants/${id}/refunds`} emphasis={counts.pendingRefunds > 0}>
                <Count value={counts.pendingRefunds} />
              </Kpi>
            </KpiGrid>
          )}
        </Pane>
        <p className="mt-2 text-sm text-text-2">{t('super.view.todayNote')}</p>
      </div>

      <div>
        <SectionHeader title={t('super.view.inside')} />
        <Pane query={query} rows={4} shape="kpi">
          {({ counts }) => (
            <KpiGrid className="grid-cols-2 lg:grid-cols-4">
              {[
                ['menu', 'menu', counts.items, 'items'],
                ['tables', 'qr', counts.tables, 'tables'],
                ['staff', 'staff', counts.staff, 'staff'],
                ['menu', 'dashboard', counts.categories, 'categories'],
              ].map(([tab, art, n, key]) => (
                <Kpi key={key} art={art} label={t(`super.view.count.${key}`)} to={`/super/restaurants/${id}/${tab}`}>
                  <Count value={n} />
                </Kpi>
              ))}
            </KpiGrid>
          )}
        </Pane>
      </div>

      <div>
        <SectionHeader title={t('super.detail.info')} />
        <SoftCard elevate="lg" innerClassName="p-5 md:p-6">
          <dl className="divide-y divide-border-soft">
            <Row icon={Percent} label={t('super.detail.vat')}>
              {r.vatPercent}%
            </Row>
            <Row icon={ReceiptText} label={t('super.detail.service')}>
              {r.serviceChargePercent}%
            </Row>
            <Row icon={Phone} label={t('super.detail.phone')}>
              {r.phone ? <span dir="ltr">{r.phone}</span> : none}
            </Row>
            <Row icon={MapPin} label={t('super.detail.address')}>
              {r.address ?? none}
            </Row>
            <Row icon={CalendarDays} label={t('super.detail.created')}>
              {r.createdAt ? formatDateTime(r.createdAt) : none}
            </Row>
          </dl>
        </SoftCard>
      </div>
    </div>
  );
}

