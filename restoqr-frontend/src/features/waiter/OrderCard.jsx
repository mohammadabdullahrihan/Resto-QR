import { Link } from 'react-router-dom';
import { CheckCheck, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { tableTitle } from '../../lib/tableTitle.js';
import { Button, cx, PriceTag, StatusChip } from '../../components/ui/index.js';
import SoftCard from '../../components/staff/SoftCard.jsx';
import { elapsedSeconds } from '../../lib/format.js';
import { DishStack, useDishPhotos } from '../../components/staff/DishPhoto.jsx';
import OrderAge from './OrderAge.jsx';
import { itemCount } from './orderUtils.js';

/**
 * One order in the inbox lists. The whole top part is a link to the review screen (W2): a waiter always opens an order
 * and looks at it before confirming or rejecting it (02 §4.3). A ready order carries its own "served" button below the link
 * (a button inside a link would not be valid).
 */
export default function OrderCard({ order, tableLabel, now, fresh = false, showStatus = false, onServe, serving = false }) {
  const { t } = useTranslation();
  const seconds = elapsedSeconds(order.placedAt, now);
  const photos = useDishPhotos();
  return (
    <SoftCard bare lift className={cx(fresh && 'animate-new-order')}>
      <div className="overflow-hidden rounded-2xl bg-surface">
      <Link to={`/staff/waiter/orders/${order.id}`} className="block p-4 transition-ui hover:bg-surface-2 focus-visible:-outline-offset-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span id={`order-${order.id}`} className="type-heading text-text">
            {tableTitle(t, 'waiter.order.table', tableLabel ?? '—')}
          </span>
          {fresh && (
            <span data-testid="fresh-chip" className="rounded-full bg-info-bg px-3 py-1 text-sm font-bold text-info">
              {t('waiter.order.new')}
            </span>
          )}
          <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {showStatus && <StatusChip status={order.status} />}
            <OrderAge seconds={seconds} plain={showStatus} />
          </span>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <DishStack items={order.items} photos={photos} />
          <span className="min-w-0 flex-1 text-base text-text-2">
            <span className="tabular-nums">{t('waiter.order.no', { no: order.orderNo })}</span>
            {' · '}
            <span>{t(`waiter.order.source.${order.source}`, { defaultValue: order.source })}</span>
            {' · '}
            <span>{t('waiter.order.items', { count: itemCount(order) })}</span>
          </span>
          <PriceTag paisa={order.total} size="lg" />
          <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-text-3" />
        </div>
      </Link>
      {onServe && order.status === 'ready' && (
        <div className="border-t border-border-soft p-3">
          <Button size="lg" className="w-full" loading={serving} aria-describedby={`order-${order.id}`} onClick={() => onServe(order)}>
            <CheckCheck aria-hidden="true" className="size-5" />
            {t('waiter.actions.serve')}
          </Button>
        </div>
      )}
      </div>
    </SoftCard>
  );
}
