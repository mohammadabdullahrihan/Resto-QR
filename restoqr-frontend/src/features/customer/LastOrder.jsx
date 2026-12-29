import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Skeleton, StatusChip } from '../../components/ui/index.js';
import { errorCode } from '../../lib/errors.js';
import { useLastOrder } from './orderApi.js';
import { useCustomer } from './context.js';
import Plate from './Plate.jsx';
import { clearLastOrderId, getLastOrderId } from './session.js';

/** "Your order" shortcut to the last order placed from this phone (tracking is a separate page and the menu is the home). */
export default function LastOrder({ tableId }) {
  const { t } = useTranslation();
  const { base, byId } = useCustomer();
  const [id] = useState(() => getLastOrderId(tableId));
  const { data: order, error, isLoading } = useLastOrder(id);
  useEffect(() => {
    // The order is gone (or was never this table's): forget it.
    if (error && errorCode(error) === 'NOT_FOUND') clearLastOrderId(tableId);
  }, [error, tableId]);
  if (isLoading) return <Skeleton className="h-16 w-full rounded-3xl" />; // keeps the menu from jumping down when the shortcut appears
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
