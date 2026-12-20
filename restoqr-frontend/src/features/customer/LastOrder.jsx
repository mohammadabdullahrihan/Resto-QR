import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ReceiptText } from 'lucide-react';
import { IconTile, StatusChip } from '../../components/ui/index.js';
import { errorCode } from '../../lib/errors.js';
import { useLastOrder } from './api.js';
import { useCustomer } from './context.js';
import { clearLastOrderId, getLastOrderId } from './session.js';

/** "Your order" shortcut to the last order placed from this phone (tracking is a separate page and the menu is the home). */
export default function LastOrder({ tableId }) {
  const { t } = useTranslation();
  const { base } = useCustomer();
  const [id] = useState(() => getLastOrderId(tableId));
  const { data: order, error } = useLastOrder(id);
  useEffect(() => {
    // The order is gone (or was never this table's): forget it.
    if (error && errorCode(error) === 'NOT_FOUND') clearLastOrderId(tableId);
  }, [error, tableId]);
  if (!order || order.status === 'paid' || order.status === 'cancelled') return null;
  return (
    <Link to={`${base}/order/${order.id}`} className="surface-tinted surface-interactive flex min-h-14 items-center gap-3 p-3">
      <IconTile icon={ReceiptText} solid />
      <span className="min-w-0 flex-1 type-subheading">{t('customer.menu.lastOrder', { no: order.orderNo })}</span>
      <StatusChip status={order.status} />
    </Link>
  );
}
