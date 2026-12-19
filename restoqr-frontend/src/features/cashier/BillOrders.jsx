import { useTranslation } from 'react-i18next';
import { Card, Money, StatusChip } from '../../components/ui/index.js';

/** The orders of a session as the cashier sees them: status, lines, and whether they are in the bill. */
export default function BillOrders({ orders, selectable, deselected, onToggle }) {
  const { t } = useTranslation();
  return (
    <ul className="space-y-3">
      {orders.map((o) => {
        const payable = selectable && o.billable && o.status === 'served';
        const unserved = o.billable && o.status !== 'served';
        return (
          <li key={o.id}>
            <Card className={o.billable || o.status === 'paid' ? '' : 'bg-surface-2'}>
              <div className="flex flex-wrap items-center gap-2">
                {payable && (
                  <label className="-ml-2 flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-md focus-within:ring-2 focus-within:ring-focus">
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
                <p className="text-lg font-bold">{t('cashier.bill.order', { orderNo: o.orderNo })}</p>
                <StatusChip status={o.status} />
                {unserved && <span className="rounded-full bg-warning-bg px-3 py-1 text-sm font-medium text-warning">{t('cashier.bill.unserved')}</span>}
                {!o.billable && o.status !== 'paid' && <span className="text-sm text-text-2">{t('cashier.bill.notBilled')}</span>}
                <Money paisa={o.total} className="ml-auto text-lg font-bold" />
              </div>
              <ul className="mt-2 space-y-1 text-text-2">
                {o.items.map((i) => (
                  <li key={i.id} className="flex gap-2">
                    <span className="flex-1">
                      <span className="tabular-nums">{i.qty}</span> × {i.name}
                      {i.variant ? ` (${i.variant.name})` : ''}
                    </span>
                    <Money paisa={i.lineTotal} />
                  </li>
                ))}
              </ul>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
