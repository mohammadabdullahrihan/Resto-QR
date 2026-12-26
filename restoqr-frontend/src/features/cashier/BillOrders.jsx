import { useTranslation } from 'react-i18next';
import { cx, Money, StatusChip } from '../../components/ui/index.js';
import DishPhoto, { useDishPhotos } from '../../components/staff/DishPhoto.jsx';

/**
 * The orders of a session as the cashier sees them, laid out like the lines of a paper receipt: one block per order
 * (status, lines with a big quantity, the order total), separated by dashed rules. A checkbox says whether a served
 * order goes into this payment. It draws no card of its own: the session page wraps it, with the totals, in the receipt.
 */
export default function BillOrders({ orders, selectable, deselected, onToggle }) {
  const { t } = useTranslation();
  const photos = useDishPhotos();
  return (
    <ul className="divide-y divide-dashed divide-border">
      {orders.map((o) => {
        const payable = selectable && o.billable && o.status === 'served';
        const unserved = o.billable && o.status !== 'served';
        const muted = !o.billable && o.status !== 'paid';
        return (
          <li key={o.id} className={cx('p-4', muted && 'bg-surface-2')}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {payable && (
                <label className="-ml-2 flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-lg focus-within:ring-2 focus-within:ring-focus">
                  <input
                    type="checkbox"
                    id={`pay-${o.id}`}
                    className="size-6 accent-primary"
                    checked={!deselected.has(o.id)}
                    onChange={() => onToggle(o.id)}
                    aria-label={t('cashier.bill.select', { orderNo: o.orderNo })}
                  />
                </label>
              )}
              <p className="type-subheading font-bold text-text">{t('cashier.bill.order', { orderNo: o.orderNo })}</p>
              <StatusChip status={o.status} />
              {unserved && <span className="rounded-full bg-warning-bg px-3 py-1 text-sm font-medium text-warning ring-1 ring-inset ring-current/15">{t('cashier.bill.unserved')}</span>}
              {!o.billable && o.status !== 'paid' && <span className="text-sm text-text-2">{t('cashier.bill.notBilled')}</span>}
              <Money paisa={o.total} className="ml-auto text-lg font-bold text-text" />
            </div>
            <ul className="mt-3 space-y-2">
              {o.items.map((i) => (
                <li key={i.id} className="flex items-start gap-3">
                  <DishPhoto id={i.menuItemId} photos={photos} size="sm" />
                  <span className="min-w-10 rounded-lg bg-surface-2 px-2 py-1 text-center text-base font-bold tabular-nums text-text">{i.qty}×</span>
                  <span className="flex-1 pt-1 text-text">
                    {i.name}
                    {i.variant ? ` (${i.variant.name})` : ''}
                  </span>
                  <Money paisa={i.lineTotal} className="pt-1 text-text-2" />
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
