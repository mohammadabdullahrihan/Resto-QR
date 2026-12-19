import { Link } from 'react-router-dom';
import { CheckCheck, QrCode, Sparkles, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, cx, Money, StatusChip } from '../../components/ui/index.js';
import { elapsedSeconds } from '../../lib/format.js';
import OrderAge from './OrderAge.jsx';
import { ageLevel, itemCount } from './orderUtils.js';

const EDGE = { ok: 'border-l-border-strong', warn: 'border-l-warning', late: 'border-l-danger' };

/**
 * One order in the inbox lists. The whole top part is a link to the review screen (W2); a ready order also
 * carries its own "served" button (a button inside a link would not be valid, so it sits below the link).
 */
export default function OrderCard({ order, tableLabel, now, fresh = false, showStatus = false, onServe, serving = false }) {
  const { t } = useTranslation();
  const seconds = elapsedSeconds(order.placedAt, now);
  const level = showStatus ? 'ok' : ageLevel(seconds);
  const SourceIcon = order.source === 'qr' ? QrCode : UserRound;
  return (
    <div className={cx('rounded-lg border border-l-4 bg-surface elevate-sm', EDGE[level], fresh && 'animate-new-order')}>
      <Link to={`/staff/waiter/orders/${order.id}`} className="block min-h-12 rounded-lg p-4 hover:bg-surface-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-lg font-bold">{t('waiter.order.table', { label: tableLabel ?? '—' })}</span>
          <span className="text-sm text-text-2">{t('waiter.order.no', { no: order.orderNo })}</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 text-caption text-text-2">
            <SourceIcon aria-hidden="true" className="size-4" />
            {t(`waiter.order.source.${order.source}`, { defaultValue: order.source })}
          </span>
          {fresh && (
            <span data-testid="fresh-chip" className="inline-flex items-center gap-1 rounded-full bg-info-bg px-2 text-caption font-medium text-info">
              <Sparkles aria-hidden="true" className="size-4" />
              {t('waiter.order.new')}
            </span>
          )}
          <span className="ml-auto flex items-center gap-2">
            {showStatus && <StatusChip status={order.status} />}
            <OrderAge seconds={seconds} plain={showStatus} />
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 text-text-2">
          <span>{t('waiter.order.items', { count: itemCount(order) })}</span>
          <Money paisa={order.total} className="text-lg font-medium text-text" />
        </div>
      </Link>
      {onServe && order.status === 'ready' && (
        <div className="border-t border-border p-2">
          <Button size="lg" className="w-full" loading={serving} onClick={() => onServe(order)}>
            <CheckCheck aria-hidden="true" className="size-5" />
            {t('waiter.actions.serve')}
          </Button>
        </div>
      )}
    </div>
  );
}
