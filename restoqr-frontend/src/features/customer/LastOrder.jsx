import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Skeleton, StatusChip } from '../../components/ui/index.js';
import { errorCode } from '../../lib/errors.js';
import { useLastOrder } from './orderApi.js';
import { useCustomer } from './context.js';
import Plate from './Plate.jsx';
import { getOrderIds, removeOrderId } from './session.js';

/** One order of this phone as a link to its tracking page; nothing once it is paid, cancelled or gone. */
function OrderRow({ tableId, id, first }) {
  const { t } = useTranslation();
  const { base, byId } = useCustomer();
  const { data: order, error, isLoading } = useLastOrder(id);
  useEffect(() => {
    // The order is gone (or was never this table's): forget it.
    if (error && errorCode(error) === 'NOT_FOUND') removeOrderId(tableId, id);
  }, [error, tableId, id]);
  if (isLoading) return first ? <Skeleton className="h-16 w-full rounded-3xl" /> : null; // keeps the menu from jumping down when the shortcut appears
  if (!order || order.status === 'paid' || order.status === 'cancelled') return null;
  return (
    <Link to={`${base}/order/${order.id}`} className="surface-soft surface-interactive flex min-h-16 items-center gap-3 p-3">
      <span aria-hidden="true" className="flex -space-x-3">
        {order.items.slice(0, 3).map((line, i) => (
          <Plate key={i} item={[...byId.values()].find((m) => m.nameBn === line.name)} edge="border-2" className="size-10" />
        ))}
      </span>
      <span className="min-w-0 flex-1 type-subheading">{t('customer.menu.lastOrder', { no: order.orderNo })}</span>
      <StatusChip status={order.status} />
    </Link>
  );
}

/**
 * "Your orders": every order placed from this phone at this table that is still going, newest first (D107: a second order used to
 * push the first one off the screen). `exclude` leaves out the order whose page is open. Tracking is a separate page; the menu is the home.
 */
export default function LastOrder({ tableId, exclude = null, heading = null }) {
  const [ids] = useState(() => getOrderIds(tableId));
  const shown = ids.filter((id) => id !== exclude);
  if (shown.length === 0) return null;
  return (
    <div className="space-y-2">
      {heading && <h2 className="type-subheading text-text-2">{heading}</h2>}
      {shown.map((id, i) => (
        <OrderRow key={id} tableId={tableId} id={id} first={i === 0} />
      ))}
    </div>
  );
}
