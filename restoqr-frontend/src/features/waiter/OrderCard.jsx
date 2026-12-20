import { Link } from 'react-router-dom';
import { CheckCheck, ChevronRight, QrCode, ShoppingBag, Sparkles, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, cx, PriceTag, StatusChip } from '../../components/ui/index.js';
import { elapsedSeconds } from '../../lib/format.js';
import OrderAge from './OrderAge.jsx';
import { ageLevel, itemCount } from './orderUtils.js';

// The coloured strip on the left edge. Waiting orders: blue while fine, amber then red as they age (the age chip says it in
// words and an icon too). Orders in progress: the colour of their status chip.
const AGE_STRIP = { ok: 'bg-info', warn: 'bg-warning', late: 'bg-danger' };
const STATUS_STRIP = { confirmed: 'bg-status-confirmed-fg', preparing: 'bg-status-preparing-fg', ready: 'bg-status-ready-fg' };

/**
 * One order in the inbox lists. The whole top part is a link to the review screen (W2): a waiter always opens an order
 * and looks at it before confirming or rejecting it (02 §4.3). A ready order carries its own "served" button below the link
 * (a button inside a link would not be valid).
 */
export default function OrderCard({ order, tableLabel, now, fresh = false, showStatus = false, onServe, serving = false }) {
  const { t } = useTranslation();
  const seconds = elapsedSeconds(order.placedAt, now);
  const level = showStatus ? 'ok' : ageLevel(seconds);
  const strip = showStatus ? (STATUS_STRIP[order.status] ?? 'bg-border-strong') : AGE_STRIP[level];
  const SourceIcon = order.source === 'qr' ? QrCode : UserRound;
  return (
    <div className={cx('surface-card flex overflow-hidden', fresh && 'animate-new-order')}>
      <span aria-hidden="true" data-testid="status-strip" className={cx('w-2 shrink-0', strip)} />
      <div className="min-w-0 flex-1">
        <Link to={`/staff/waiter/orders/${order.id}`} className="block p-4 transition-ui hover:bg-brand-soft focus-visible:-outline-offset-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="type-title text-text">{t('waiter.order.table', { label: tableLabel ?? '—' })}</span>
            {fresh && (
              <span data-testid="fresh-chip" className="inline-flex items-center gap-1 rounded-full bg-info-bg px-3 py-1 text-sm font-medium text-info">
                <Sparkles aria-hidden="true" className="size-4" />
                {t('waiter.order.new')}
              </span>
            )}
            <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {showStatus && <StatusChip status={order.status} />}
              <OrderAge seconds={seconds} plain={showStatus} />
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-base font-medium tabular-nums text-text-2">{t('waiter.order.no', { no: order.orderNo })}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-3 py-1 text-sm font-medium text-text-2">
              <SourceIcon aria-hidden="true" className="size-4" />
              {t(`waiter.order.source.${order.source}`, { defaultValue: order.source })}
            </span>
            <span className="inline-flex items-center gap-2 text-base text-text-2">
              <ShoppingBag aria-hidden="true" className="size-5" />
              <span>{t('waiter.order.items', { count: itemCount(order) })}</span>
            </span>
            <span className="ml-auto flex items-center gap-2">
              <PriceTag paisa={order.total} size="lg" />
              <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-text-3" />
            </span>
          </div>
        </Link>
        {onServe && order.status === 'ready' && (
          <div className="border-t border-border-soft p-3">
            <Button size="lg" className="w-full" loading={serving} onClick={() => onServe(order)}>
              <CheckCheck aria-hidden="true" className="size-5" />
              {t('waiter.actions.serve')}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
